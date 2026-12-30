import { Inspector } from './Inspector'
import { Stage } from './Stage'
import { Timeline } from './Timeline'

/** The full editor. Loaded only when someone chooses to edit. */
export default function Workspace() {
  return (
    <>
      <Stage />
      <Inspector />
      <Timeline />
    </>
  )
}
