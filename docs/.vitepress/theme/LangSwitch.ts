import { defineComponent, h } from 'vue'
import { useData, withBase } from 'vitepress'
import { languageTarget } from '../i18n-routes'
import { rememberLocale } from '../locale-redirect'

/**
 * Language switcher that keeps the current page when a translation exists.
 * Rendered twice: compact in the desktop nav bar, and with full labels inside
 * the mobile menu.
 */
export default defineComponent({
  name: 'LangSwitch',
  props: {
    screen: { type: Boolean, default: false },
  },
  setup(props) {
    const { page, localeIndex } = useData()

    return () => {
      const isChinese = localeIndex.value === 'zh'
      const target = languageTarget(page.value.relativePath, localeIndex.value)

      const currentLabel = props.screen ? (isChinese ? '简体中文' : 'English') : isChinese ? '中文' : 'EN'
      const otherLabel = props.screen ? (isChinese ? 'English' : '简体中文') : isChinese ? 'EN' : '中文'
      const currentLang = isChinese ? 'zh-CN' : 'en-US'
      const label = isChinese ? '语言' : 'Language'

      return h(
        'nav',
        {
          class: ['lang-switch', props.screen ? 'lang-switch--screen' : 'lang-switch--nav'],
          'aria-label': label,
        },
        [
          h(
            'span',
            {
              class: 'lang-switch__item is-active',
              lang: currentLang,
              'aria-current': 'page',
            },
            currentLabel,
          ),
          h('span', { class: 'lang-switch__divider', 'aria-hidden': 'true' }, '/'),
          h(
            'a',
            {
              class: 'lang-switch__item',
              href: withBase(target.href),
              hreflang: target.lang,
              lang: target.lang,
              onClick: () => rememberLocale(target.lang.startsWith('zh') ? 'zh' : 'en'),
            },
            otherLabel,
          ),
        ],
      )
    }
  },
})
