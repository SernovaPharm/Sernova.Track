// Compatibility shim.
// Older cached builds of shared-i18n.js imported this module for the phonetic
// transliteration engine. That engine was removed (UI text is English in the code and
// (the UI is English in the code), so these exports are safe no-ops. The file
// stays so a browser still holding an old cached module does not fail to boot.
export function translateData(s) { return s; }
export function addPhrases() {}
