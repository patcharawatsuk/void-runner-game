const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Split without losing whitespace or separating combining marks; measure with the actual font. */
export function textPages(text: string, fits: (text: string) => boolean): string[] {
  const segments = Array.from(segmenter.segment(text), entry => entry.segment);
  const pages: string[] = [];
  let offset = 0;
  while (offset < segments.length) {
    let low = 1;
    let high = segments.length - offset;
    let fit = 1;
    while (low <= high) {
      const middle = Math.floor((low + high) / 2);
      if (fits(segments.slice(offset, offset + middle).join(''))) { fit = middle; low = middle + 1; }
      else high = middle - 1;
    }
    const chunk = segments.slice(offset, offset + fit);
    const space = chunk.lastIndexOf(' ');
    if (offset + fit < segments.length && space > chunk.length / 2) fit = space + 1;
    pages.push(segments.slice(offset, offset + fit).join(''));
    offset += fit;
  }
  return pages.length ? pages : [''];
}
