type Stop = [number, number] | null
export const HL: {
  inject(root: Document): void
  mk(tag: string, attrs: Record<string, string>, parent: Element): SVGSVGElement
  reducedMotion(): boolean
  tour(stage: Element, stops: Stop[], onStop?: (i: number) => void): { stop(): void }
}
