// Shared by the static landing page and Next's classic calculator.
const orosiPricing = {
  rates: [15000, 25000, 35000],
  terms: [{ months: 3, off: 0 }, { months: 6, off: 5 }, { months: 12, off: 10 }],
  units: { min: 2, max: 10000, initial: 24 },
  freeMonths: 2,
}
const annual = orosiPricing.terms[orosiPricing.terms.length - 1]
const annualRates = orosiPricing.rates.map(rate => Math.round(rate * (100 - annual.off) / 100))
if (typeof module !== 'undefined') module.exports = { ...orosiPricing, annualRates }
