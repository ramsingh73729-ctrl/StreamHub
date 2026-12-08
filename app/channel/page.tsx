import ChannelPage from '../../components/streamhub/channel-page';
import '../streamhub/streamhub.css';
import '../watch/watch.css';
import '../search/search.css';
export default function Page(){return <><script dangerouslySetInnerHTML={{__html:`try{document.documentElement.dataset.shTheme=JSON.parse(localStorage.getItem('streamhub-ui')||'{}').theme==='dark'?'dark':'light'}catch(e){}`}}/><ChannelPage/></>}
