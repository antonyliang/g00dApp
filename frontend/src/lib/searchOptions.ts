export type SearchDropdownOption = { label: string; value: string | number }

export function filterAndSortOptions(options: SearchDropdownOption[], search: string): SearchDropdownOption[] {
  if (search.trim() === '') {
    return [...options].sort((a, b) => a.label.localeCompare(b.label))
  }

  const searchLower = search.toLowerCase()
  const searchWords = searchLower.split(/\s+/).filter(Boolean)
  const endsWithSpace = search.endsWith(' ')

  const optionMeta = options.map(opt => ({
    opt,
    labelLower: opt.label.toLowerCase(),
    labelWords: opt.label.toLowerCase().split(/\s+/),
  }))

  function getScore(meta: { opt: SearchDropdownOption; labelLower: string; labelWords: string[] }): number {
    const allWordsPresent = searchWords.every((word, i) => {
      if (endsWithSpace && i === searchWords.length - 1) {
        return meta.labelWords.includes(word)
      }
      return meta.labelWords.some(w => w.includes(word))
    })
    if (!allWordsPresent) return -1

    if (meta.labelLower === searchLower) return 100
    if (meta.labelWords[0] === searchLower) return 90
    if (meta.labelWords.some(w => w === searchLower)) return 85
    if (meta.labelWords[0].startsWith(searchLower)) return 80
    if (meta.labelWords.some(w => w.startsWith(searchLower))) return 75
    if (meta.labelWords.some(w => w.includes(searchLower))) return 65
    return 60
  }

  return optionMeta
    .map(meta => ({ opt: meta.opt, score: getScore(meta) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.opt.label.localeCompare(b.opt.label)))
    .map(({ opt }) => opt)
}
