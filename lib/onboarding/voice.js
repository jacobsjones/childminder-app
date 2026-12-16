// Turns what someone says to a first-run question into an answer. iOS and
// browsers write speech differently ("£6.50", "6 pounds 50", "six fifty"),
// so each reader accepts the common forms. Every function returns null or ''
// when it can't tell, and the screen then shows what was heard to fix by hand.

const LEAD_INS = /^(?:(?:my|her|his|their|the) name(?: is|'s)|i am|i'm|im|call me|it is|it's|its|this is|we are called|we're called|they're called|she's called|he's called|it's called|called|she is|he is|they are)\s+/i;

const tidy = (text) => String(text ?? '')
    .replace(/[’‘]/g, "'")
    .trim()
    .replace(/[.!?,]+$/, '')
    .trim();

const withoutLeadIn = (text) => {
    let result = tidy(text);
    // "It's called Little Acorns": strip both lead-ins.
    for (let i = 0; i < 2; i += 1) result = result.replace(LEAD_INS, '');
    return result.trim();
};

const capitalise = (word) => word.replace(/(^|[-\s])(\p{L})/gu, (_, gap, letter) => gap + letter.toUpperCase());

/** "my name is sam jones" → "Sam Jones". */
export function spokenName(text) {
    return capitalise(withoutLeadIn(text)).replace(/[’]/g, "'");
}

/** "her name is ruby" → "Ruby" (first name only). */
export function spokenFirstName(text) {
    return spokenName(text).split(/\s+/)[0] || '';
}

/** Free text such as a business name, without a lead-in. */
export function spokenText(text) {
    const result = withoutLeadIn(text);
    return result.charAt(0).toUpperCase() + result.slice(1);
}

const UNITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

/** Words to digits: "twelve pounds twenty five" → ["12", "pounds", "25"]. */
function numberTokens(text) {
    const words = String(text ?? '').toLowerCase().replace(/£/g, ' £ ').replace(/[’‘]/g, "'").replace(/-/g, ' ').split(/[\s,]+/).filter(Boolean);
    const out = [];
    for (const word of words) {
        const unit = UNITS.indexOf(word);
        const tens = TENS[word];
        const last = out[out.length - 1];
        if (unit >= 1 && unit <= 9 && last?.tens) {
            last.value += unit;
            last.tens = false;
        } else if (word === 'hundred' && last?.number && last.value < 10) {
            last.value *= 100;
        } else if (unit >= 0) {
            out.push({ number: true, value: unit });
        } else if (tens) {
            out.push({ number: true, value: tens, tens: true });
        } else if (/^\d+(\.\d+)?$/.test(word)) {
            out.push({ number: true, value: Number(word), decimal: word.includes('.') });
        } else if (word !== 'and') {
            out.push({ word });
        }
    }
    return out;
}

/** "six pounds fifty", "£6.50", "6 pounds 50" → 6.5; null when it can't tell or it's over £100. */
export function spokenRate(text) {
    const tokens = numberTokens(text);
    const first = tokens.findIndex((t) => t.number);
    if (first < 0) return null;
    let value = tokens[first].value;
    if (!tokens[first].decimal) {
        let next = first + 1;
        if (/^(pounds?|quid)$/.test(tokens[next]?.word ?? '')) next += 1;
        const pence = tokens[next];
        if (pence?.number && !pence.decimal && pence.value < 100) value += pence.value / 100;
    }
    value = Math.round(value * 100) / 100;
    return value >= 0 && value <= 100 ? value : null;
}

const CHOICE_WORDS = [
    ['assistant', /\b(assistant|helper)\b/],
    ['nanny', /\bnann(y|ie|ies)\b/],
    ['registered', /\b(registered|child ?minder)\b/],
    ['other', /\b(something else|other|neither|none of)/],
];

/** The option value whose key word was said, or null. */
export function spokenChoice(text, options) {
    const said = tidy(text).toLowerCase();
    const match = CHOICE_WORDS.find(([value, pattern]) => options.includes(value) && pattern.test(said));
    return match ? match[0] : null;
}

/** true for yes, false for no or not now, null when unclear. */
export function spokenYesNo(text) {
    const said = tidy(text).toLowerCase();
    if (/\b(no|nope|nah|not now|not yet|later|don't|do not)\b/.test(said)) return false;
    if (/\b(yes|yeah|yep|yup|sure|ok|okay|please|remind me|go on|definitely)\b/.test(said)) return true;
    return null;
}
