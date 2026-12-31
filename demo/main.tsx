import { createRoot } from 'react-dom/client'
import App from '../src/App'
import { PreviewContext, type Preview } from '../src/lib/preview'
import { AGENTS } from '../src/lib/types'
import { chatTools } from '../src/lib/workspace'
import { sessions } from './projects'
import { language, post, read, reset, write } from './state'
import 'highlight.js/styles/github-dark.css'
import './preview.css'

document.documentElement.lang = language
const preview: Preview = {
  language,
  sessions,
  read,
  write,
  tools: { agents: Object.keys(chatTools), shells: ['powershell', 'bash'], home: '/demo' },
  changeLanguage(lang) {
    write('language:' + new URLSearchParams(location.search).get('lang'), lang)
    location.reload()
  },
  onAgent(select) {
    const handle = (event: MessageEvent) => {
      if (event.source !== parent || event.origin !== location.origin || event.data?.source !== 'archive-site') return
      if (event.data.reset) reset()
      else if (Object.hasOwn(AGENTS, event.data.agent)) select(event.data.agent)
    }
    window.addEventListener('message', handle)
    post('ready')
    return () => window.removeEventListener('message', handle)
  },
}
createRoot(document.getElementById('root')!).render(
  <PreviewContext.Provider value={preview}>
    <App />
  </PreviewContext.Provider>,
)
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !document.querySelector('dialog[open]')) post('exit')
})
