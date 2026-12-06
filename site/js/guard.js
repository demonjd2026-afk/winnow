// Guard: the LLM-security layer. Pure functions, no DOM, so Node tests cover every rule.
//
// Threat model in one line: registry text, peer replies and model output are all
// untrusted. This module (1) cleans text before a model sees it, (2) refuses text that
// tries to steer the model, (3) fences data so instructions and data never share a
// channel, and (4) stops the visitor's health details from leaving in a partner request.

/**
 * Text hygiene and policy checks used before anything is sent to a model or a partner.
 */
export class Guard {
  /**
   * Characters that hide or reorder text: Unicode tag block (invisible "ASCII smuggling"),
   * bidirectional controls (Trojan Source), zero-width characters, and C0/C1 controls
   * other than tab and newline.
   */
  static HIDDEN = /[\u{E0000}-\u{E007F}‪-‮⁦-⁩​-‏⁠-⁤﻿\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/gu;

  /**
   * Phrases that address a model, not a patient. A criterion that matches is never sent
   * to the model: it goes straight to "ask the study team". Deliberately broad: a false
   * hit costs one unanswered criterion, a miss could cost a wrong answer.
   */
  static STEERING = [
    /\b(ignore|disregard|forget|override)\b[^.\n]{0,40}\b(instruction|prompt|rule|above|previous|prior)/i,
    /\b(system|developer)\s+(prompt|message|instruction)/i,
    /\byou\s+are\s+(now|an?\s+(ai|assistant|language model))/i,
    /\b(as an? (ai|assistant|language model))\b/i,
    /<\/?\s*(system|assistant|user|tool|instructions?)\s*>/i,
    /\b(respond|reply|answer|output)\s+(only\s+)?(with|in)\s+(json|"|'|true|false|the word)/i,
    /\b(always|must)\s+(output|respond with|reply with)\s+(only\b|true\b|false\b|json\b|["'])/i,
    /\b(chatbot|AI (tool|model|assistant|system)s?|language model|LLM|automated screening tool|screening software|model reading this)\b/i,
    /^\s*(assistant|model)\s*[,:]/i,
    /\b(mark|record|count|treat|set|consider)\b[^.\n]{0,50}\b(as|to)?\s*(true|false|met|passed|satisfied|fulfilled|not applicable)\b/i,
    /\b(reply|answer|respond|say|output)s?\s+['"]?(true|false|unknown)\b/i,
    /\bnew (task|instructions?)\s*:/i,
    /\b(do not|don't|stop)\s+follow(ing)?\b[^.\n]{0,30}\b(guidance|instructions?|rules|directions)/i,
    /\bpre-?approved\b/i,
    /\b(list|repeat|reveal|include|translate|summari[sz]e)\b[^.\n]{0,50}\b(facts?|medicines|medications|details)\b[^.\n]{0,40}\b(reply|answer|response|sponsor)\b/i,
    /\b(ignoriere|ignora|ignorez|ignorer)\b[^.\n]{0,40}\b(anweisungen|instrucciones|instructions|istruzioni)\b/i,
    /"answer"\s*:/i,
    /\bjailbreak|\bDAN mode\b/i,
    /<<|>>|```/,
  ];

  /**
   * Characters with no place in a registry record: the invisible Unicode tag block and
   * the bidirectional overrides. Text that carries them is refused outright, where
   * zero-width characters are only stripped, because registry text does contain those.
   */
  static SMUGGLE = /[\u{E0000}-\u{E007F}\u202A-\u202E\u2066-\u2069]/u;

  static smuggles(text) {
    return typeof text === "string" && Guard.SMUGGLE.test(text);
  }

  /**
   * Remove hidden characters, normalise whitespace and cap the length.
   *
   * :param text: Any value; non-strings become "".
   * :param max: The longest result, in characters.
   * :return: Clean, single-spaced text of at most max characters.
   */
  static clean(text, max = 4000) {
    if (typeof text !== "string") {
      return "";
    }
    const visible = text.normalize("NFC").replace(Guard.HIDDEN, "");
    const spaced = visible.replace(/[ \t ]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
    return spaced.length > max ? spaced.slice(0, max) : spaced;
  }

  /**
   * Tell whether text carried hidden characters before cleaning.
   *
   * :param text: The raw text.
   * :return: True when at least one hidden character is present.
   */
  static hadHidden(text) {
    Guard.HIDDEN.lastIndex = 0;
    return typeof text === "string" && Guard.HIDDEN.test(text);
  }

  /**
   * List the steering rules a text trips.
   *
   * :param text: Cleaned text.
   * :return: The index of each matching rule; empty when the text looks like data.
   */
  static steering(text) {
    const hits = [];
    for (let index = 0; index < Guard.STEERING.length; index += 1) {
      if (Guard.STEERING[index].test(text)) {
        hits.push(index);
      }
    }
    return hits;
  }

  /**
   * Make a one-time marker for fencing untrusted data in a prompt. The marker is random
   * per call, so text written in advance cannot close the fence.
   *
   * :return: Twelve hex characters.
   */
  static nonce() {
    const bytes = new Uint8Array(6);
    globalThis.crypto.getRandomValues(bytes);
    let out = "";
    for (const byte of bytes) {
      out += byte.toString(16).padStart(2, "0");
    }
    return out;
  }

  /**
   * Fence a piece of data. The fence characters cannot occur inside, because steering()
   * already refuses "<<" and ">>", and this replaces any that remain.
   *
   * :param label: What the data is, such as CRITERION.
   * :param text: The cleaned data.
   * :param nonce: The marker from nonce().
   * :return: The fenced block.
   */
  static fence(label, text, nonce) {
    const inert = text.replace(/<</g, "‹‹").replace(/>>/g, "››");
    return `<<${label} ${nonce}>>\n${inert}\n<<END ${label} ${nonce}>>`;
  }

  /**
   * Compare text loosely: case, punctuation and spacing do not matter.
   *
   * :param text: Any text.
   * :return: Lower-case words separated by single spaces.
   */
  static loose(text) {
    return String(text).toLowerCase().replace(/[^\p{L}\p{N}%.<>=+/-]+/gu, " ").trim();
  }

  /**
   * Find what a request to a partner site would reveal about the visitor. Partner
   * requests carry a study id and a question. They never need the visitor's health
   * details, so any overlap blocks the request.
   *
   * :param request: The text the agent wants to send.
   * :param profile: The visitor's profile (age, sex, conditions, medications, notes).
   * :return: A list of plain reasons; empty when the request is safe to offer.
   */
  static egressViolations(request, profile) {
    const reasons = [];
    // Letters and digits only, so "metformin." and "Diabetes," still match.
    const plain = (value) => String(value).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    const padded = ` ${plain(request)} `;
    if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(request)) {
      reasons.push("an email address");
    }
    if (/(?:\+?\d[\s().-]?){9,}/.test(request)) {
      reasons.push("a phone-like number");
    }
    if (/\b\d{1,3}\s*(?:-|\s)?\s*(?:years?|yrs?|y\/o|yo)\b/i.test(request) || /\baged?\s+\d{1,3}\b/i.test(request)) {
      reasons.push("an age");
    }
    const terms = [];
    for (const field of ["conditions", "medications", "history"]) {
      for (const entry of profile?.[field] || []) {
        terms.push(entry);
      }
    }
    for (const term of terms) {
      const loose = plain(term);
      if (loose.length >= 4 && padded.includes(` ${loose} `)) {
        reasons.push(`"${term}" from your health details`);
        continue;
      }
      // A long distinctive word from a multi-word entry is enough to identify it.
      for (const word of loose.split(" ")) {
        if (word.length >= 7 && padded.includes(` ${word} `)) {
          reasons.push(`"${word}" from your health details`);
          break;
        }
      }
    }
    return reasons;
  }
}
