/** The fixed formulas on the Methodology page; rendered to HTML on the server by page.tsx. */
export const FORMULAS = {
  period: String.raw`\text{Change \%} = \frac{\mathrm{NAV}_{\text{end}} - \mathrm{NAV}_{\text{start}}}{\mathrm{NAV}_{\text{start}}} \times 100`,
  daily: String.raw`d_i = \frac{\mathrm{NAV}_i - \mathrm{NAV}_{i-1}}{\mathrm{NAV}_{i-1}} \times 100`,
  indexed: String.raw`\text{Indexed}_i = \frac{\mathrm{NAV}_i}{\mathrm{NAV}_{\text{first}}} \times 100`,
  alert: String.raw`\left| d_i \right| \geq t`,
  volatility: String.raw`\sigma = \sqrt{\frac{\sum_{i=1}^{n} (d_i - \bar{d})^2}{n - 1}}`,
  drawdown: String.raw`\text{Max drawdown} = \min_i \frac{\mathrm{NAV}_i - \max_{j \leq i} \mathrm{NAV}_j}{\max_{j \leq i} \mathrm{NAV}_j} \times 100`,
  bestworst: String.raw`\text{Best} = \max_i d_i \qquad \text{Worst} = \min_i d_i`,
} as const;

export type FormulaKey = keyof typeof FORMULAS;
