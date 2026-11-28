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

Runtime.run(application)
