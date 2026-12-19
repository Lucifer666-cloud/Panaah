import {createRoot} from 'react-dom/client'
import App from './app/App'
import { ActivityStoreProvider } from './services/activityStore'
import './styles.css'

createRoot(document.getElementById('root')!).render(<ActivityStoreProvider><App /></ActivityStoreProvider>)
