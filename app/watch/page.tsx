import Watch from '../../components/streamhub/watch';
import '../streamhub/streamhub.css';
import './watch.css';
export default function Page(){return <><script dangerouslySetInnerHTML={{__html:`try{document.documentElement.dataset.shTheme=JSON.parse(localStorage.getItem('streamhub-ui')||'{}').theme==='dark'?'dark':'light'}catch(e){}`}}/><Watch/></>}
