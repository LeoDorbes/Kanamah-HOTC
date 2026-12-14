export const ORGANIC_REACH = 72;

export type OrganicRegion = {west: number; band: number};
export const organicRegionKey = ({west, band}: OrganicRegion) => `${west},${band}`;

export function createOrganicRegionGraph(random: (salt: number, x: number, y: number) => number, reserveColony: boolean) {
  function hasChannel(column: number, band: number) {
    if (reserveColony && band === -1 && column === 0) return false;
    return column % 2 === 0 || random(20, column, band) > .3;
  }

  function regionAtColumn(column: number, band: number): OrganicRegion {
    let west = column;
    while (!hasChannel(west, band)) west--;
    return {west, band};
  }

  function eastOf({west, band}: OrganicRegion) {
    let east = west + 1;
    while (!hasChannel(east, band)) east++;
    return east;
  }

  function neighbours(region: OrganicRegion) {
    const {west, band} = region, east = eastOf(region);
    // Each active channel has an east–west crossing. A main river has a
    // north–south crossing in the middle of every elementary column.
    const adjacent = [regionAtColumn(west - 1, band), {west: east, band}];
    for (const otherBand of [band - 1, band + 1]) {
      adjacent.push(regionAtColumn(west, otherBand));
      for (let column = west + 1; column < east; column++) {
        if (hasChannel(column, otherBand)) adjacent.push({west: column, band: otherBand});
      }
    }
    return adjacent;
  }

  return {hasChannel, regionAtColumn, eastOf, neighbours};
}
