import { Runtime } from 'foldkit'
import { init, Model, update } from './model'
import { view } from './view'
import './style.css'

const application = Runtime.makeApplication({
  Model,
  init,
  update,
  view,
  container: document.getElementById('root'),
})

window.addEventListener('hashchange', ({ oldURL, newURL }) => {
  const previous = new URLSearchParams(new URL(oldURL).hash.slice(1))
  const current = new URLSearchParams(new URL(newURL).hash.slice(1))
  if (['invite', 'share'].some((key) => previous.get(key) !== current.get(key))) location.reload()
})

Runtime.run(application)
