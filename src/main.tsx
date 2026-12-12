import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/montserrat'
import '@fontsource-variable/montserrat/wght-italic.css'
import './index.css'
import App from './App'
import { DB_NAME, db } from './db/db'

db.open().catch((error) => {
  console.error(`[db] Impossible d’ouvrir la base locale ${DB_NAME}`, error)
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
