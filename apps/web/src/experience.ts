const formatter = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
export const formatXp = (xp: number) => formatter.format(xp);
