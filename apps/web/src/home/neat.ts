/** A figure without the zeros that say nothing: "30,00 km" → "30 km", "20 h 0 min" → "20 h". */
export const neat = (figure: string) => figure.replace(/[.,]00(?=\s|$)/, '').replace(/ 0 min$/, '');
