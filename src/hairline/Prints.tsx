import { useEffect, useRef } from 'react'
import { HL } from './kernel.js'
import { prints } from './figure.js'

/** Hairline figure: photos landed on photos. The ones above the pointer lift away. */
export function Prints() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const stage = ref.current!
    HL.inject(document)
    const svg = HL.mk('svg', { viewBox: '0 0 400 320', 'aria-hidden': 'true' }, stage)
    const figure = prints.mount({ stage, svg, read: { textContent: '' } }, prints.range[1])
    // One lap on arrival shows that it answers. A real pointer takes over at once.
    let lap: { stop(): void } | null = null
    const timer = HL.reducedMotion() ? 0 : window.setTimeout(() => { lap = HL.tour(stage, prints.tour) }, 900)
    return () => {
      clearTimeout(timer)
      lap?.stop()
      figure.destroy()
      svg.remove()
    }
  }, [])
  return <div ref={ref} className="prints" data-hairline="prints" role="img" aria-label="Five photos stacked in the air, each a smaller one landed on the last" />
}
