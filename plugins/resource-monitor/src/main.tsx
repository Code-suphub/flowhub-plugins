import {App,Theme} from './App';
import {ResourceHistory} from './ResourceHistory';
import {Editor} from './Widget';
import {systemHistoryView} from './history-model';
import {mountSurface} from './mount';
import './styles.css';

const surface=document.body.dataset.surface;
mountSurface((api,context)=>{
 const history=surface==='detail'?systemHistoryView(context.config?.selection?.groupId):undefined;
 return <Theme>{surface==='editor'?<Editor api={api} context={context}/>:history?
  <main className="monitor p-3 md:p-4">
    <h1 className="mb-3 text-sm font-semibold">{history.label}历史曲线</h1>
    <ResourceHistory key={history.id} api={api} groupId={history.id}/>
  </main>:<App api={api} context={context}/>}</Theme>;
});
