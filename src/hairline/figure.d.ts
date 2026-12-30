export const prints: {
  name: string
  range: [number, number, number]
  tour: ([number, number] | null)[]
  mount(
    on: { stage: Element; svg: SVGSVGElement; read: { textContent: string | null } },
    value: number,
  ): { set(value: number): void; destroy(): void }
}
