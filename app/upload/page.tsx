import Screen from '../../components/streamhub/upload';
import '../streamhub/streamhub.css';
import '../watch/watch.css';
import '../search/search.css';
import '../studio/studio.css';
export default function Page(){return <><script dangerouslySetInnerHTML={{__html:`try{document.documentElement.dataset.shTheme=JSON.parse(localStorage.getItem("streamhub-ui")||"{}").theme==="dark"?"dark":"light"}catch(e){}`}}/><Screen/></>}
