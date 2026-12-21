const naturalCompare = (a, b) =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

export function autoSortPages(pages, mode = 'name-asc') {
  const list = [...pages];

  switch (mode) {
    case 'name-asc':
      return list.sort((a, b) => {
        const cmp = naturalCompare(a.fileName, b.fileName);
        return cmp !== 0 ? cmp : a.pageIndex - b.pageIndex;
      });
    case 'name-desc':
      return list.sort((a, b) => {
        const cmp = naturalCompare(b.fileName, a.fileName);
        return cmp !== 0 ? cmp : a.pageIndex - b.pageIndex;
      });
    case 'portrait-first':
      return list.sort((a, b) => {
        if (a.orientation === b.orientation) return 0;
        return a.orientation === 'portrait' ? -1 : 1;
      });
    case 'landscape-first':
      return list.sort((a, b) => {
        if (a.orientation === b.orientation) return 0;
        return a.orientation === 'landscape' ? -1 : 1;
      });
    case 'size-desc':
      return list.sort((a, b) => b.width * b.height - a.width * a.height);
    case 'ink-desc':
      return list.sort((a, b) => (b.inkRatio || 0) - (a.inkRatio || 0));
    case 'reverse':
      return list.reverse();
    default:
      return list;
  }
}