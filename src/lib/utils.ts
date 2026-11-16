import { createCn } from 'cn/config'

// Every custom name added to a built-in Tailwind namespace in src/styles/index.css must be listed here
// (text = font sizes, radius, shadow, ease, …). Colours and font families need no entry.
export const cn = createCn({ extend: { theme: { text: ['display'] } } })
