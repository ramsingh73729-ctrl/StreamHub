import Home from '../../components/streamhub/home';
import './streamhub.css';
export default function Page(){return <><script dangerouslySetInnerHTML={{__html:`try{document.documentElement.dataset.shTheme=JSON.parse(localStorage.getItem('streamhub-ui')||'{}').theme==='dark'?'dark':'light'}catch(e){}`}}/><Home/></>}
