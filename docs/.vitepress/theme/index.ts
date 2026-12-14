import DefaultTheme from 'vitepress/theme'
import { h } from 'vue'
import LangSwitch from './LangSwitch'
import './custom.css'

export default {
  extends: DefaultTheme,
  Layout() {
    return h(DefaultTheme.Layout, null, {
      'nav-bar-content-after': () => h(LangSwitch),
      'nav-screen-content-after': () => h(LangSwitch, { screen: true }),
    })
  },
}
