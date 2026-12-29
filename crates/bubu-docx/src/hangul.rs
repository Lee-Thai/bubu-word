//! Korean syllables stored as single letters.

const LEAD: u32 = 0x1100;
const VOWEL: u32 = 0x1161;
/// One before the first tail, because a syllable may have none.
const TAIL: u32 = 0x11A7;
const SYLLABLE: u32 = 0xAC00;
const VOWELS: u32 = 21;
const TAILS: u32 = 28;
const SYLLABLES: u32 = 19 * VOWELS * TAILS;

/// Joins letters into syllables, as macOS file names and some PDF tools split them. Most
/// fonts would show the letters side by side. Both forms are the same text in Unicode.
/// Other scripts stay as they are.
pub fn compose(text: String) -> String {
    if !text
        .chars()
        .any(|c| (LEAD..=0x11FF).contains(&u32::from(c)))
    {
        return text;
    }
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        match out.chars().next_back().and_then(|last| join(last, c)) {
            Some(joined) => {
                out.pop();
                out.push(joined);
            }
            None => out.push(c),
        }
    }
    out
}

fn join(last: char, next: char) -> Option<char> {
    let (last, next) = (u32::from(last), u32::from(next));
    let within = |value: u32, start: u32, count: u32| {
        value.checked_sub(start).filter(|index| *index < count)
    };
    if let (Some(lead), Some(vowel)) = (within(last, LEAD, 19), within(next, VOWEL, VOWELS)) {
        return char::from_u32(SYLLABLE + (lead * VOWELS + vowel) * TAILS);
    }
    let syllable = within(last, SYLLABLE, SYLLABLES).filter(|s| s % TAILS == 0)?;
    let tail = within(next, TAIL, TAILS).filter(|t| *t > 0)?;
    char::from_u32(SYLLABLE + syllable + tail)
}

#[cfg(test)]
mod tests {
    use super::compose;

    #[test]
    fn joins_letters_into_syllables() {
        for (letters, syllables) in [
            ("\u{1112}\u{1161}\u{11ab}\u{1100}\u{1173}\u{11af}", "한글"),
            ("\u{1100}\u{1161}", "가"),
            // The last syllable there is.
            ("\u{1112}\u{1175}\u{11c2}", "\u{d7a3}"),
            // Half joined already.
            ("가\u{11a8}", "각"),
        ] {
            assert_eq!(compose(letters.into()), syllables);
        }
    }

    #[test]
    fn leaves_everything_else_alone() {
        for text in [
            "",
            "한글 Hợp đồng",
            // Vietnamese accents stored on their own.
            "e\u{302}\u{301} \u{1100}",
            // Letters that do not form a syllable, and old ones.
            "\u{1161}\u{1100}\u{11a8} \u{1113}\u{1161} ㅎㅏㄴ",
            // A syllable that has its tail.
            "각\u{11a8}",
        ] {
            assert_eq!(compose(text.into()), text);
        }
    }
}
