/** Lines as Open English WordNet's XML has them: a word with its meanings, and a meaning on its own. */
export const entry = (word: string, pos: string, meanings: string[], { forms = [], adjective }: { forms?: string[]; adjective?: string } = {}) =>
  [
    `<LexicalEntry id="e-${word}-${pos}">`,
    `<Lemma writtenForm="${word}" partOfSpeech="${pos}">`,
    "<Pronunciation>x</Pronunciation>",
    "</Lemma>",
    ...forms.map((f) => `<Form writtenForm="${f}"/>`),
    ...meanings.flatMap((m) => [`<Sense id="${word}-${m}" synset="${m}">`, `<SenseRelation relType="${adjective ? "pertainym" : "derivation"}" target="${adjective ?? "other"}" />`, "</Sense>"]),
    "</LexicalEntry>",
  ].join("\n");
export const synset = (id: string, definition: string, examples: string[] = []) =>
  [`<Synset id="${id}" ili="i1" members="x" partOfSpeech="n" lexfile="noun.act">`, `<Definition>${definition}</Definition>`, ...examples.map((x) => `<Example dc:source="Somebody">${x}</Example>`), "</Synset>"].join("\n");
export const wordnet = (...parts: string[]) => ['<?xml version="1.0" encoding="UTF-8"?>', "<LexicalResource>", '<Lexicon id="oewn">', ...parts.flatMap((p) => p.split("\n").map((l) => `      ${l}`)), "</Lexicon>", "</LexicalResource>"];
