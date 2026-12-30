import { createFileRoute } from '@tanstack/react-router'
import { Editor } from '../editor/Editor'

// The editor is all canvas and local files, so there is nothing to render on a server.
export const Route = createFileRoute('/')({ ssr: false, component: Editor })
