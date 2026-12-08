import Shorts from '../../components/streamhub/shorts';
import '../streamhub/streamhub.css';
import '../watch/watch.css';
import './shorts.css';
export default function Page(){return <><script dangerouslySetInnerHTML={{__html:`try{document.documentElement.dataset.shTheme=JSON.parse(localStorage.getItem('streamhub-ui')||'{}').theme==='dark'?'dark':'light'}catch(e){}`}}/><Shorts/></>}
