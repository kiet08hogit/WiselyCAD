import { ClerkGate } from './auth/clerk'
import { clerkPublishableKey } from './auth/clerkKey'
import { EditorShell } from './components/EditorShell'

export default function App() {
  if (!clerkPublishableKey) return <EditorShell />
  return (
    <ClerkGate>
      <EditorShell />
    </ClerkGate>
  )
}
