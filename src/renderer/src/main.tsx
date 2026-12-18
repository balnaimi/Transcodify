import React from 'react'
import ReactDOM from 'react-dom/client'
import './i18n'
import '@fontsource-variable/inter'
import '@fontsource-variable/sora'
import '@fontsource-variable/noto-sans-arabic'
import './styles/global.css'
import App from './App'

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
