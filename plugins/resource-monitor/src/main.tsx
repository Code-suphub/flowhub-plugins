import {App,Theme} from './App';
import {MachineHistory} from './MachineHistory';
import {CardEditor} from './Widget';
import {systemHistoryView} from './history-model';
import {mountSurface} from './mount';
import './styles.css';

const surface=document.body.dataset.surface;
mountSurface((api,context)=>{
 const history=surface==='detail'?systemHistoryView(context.config?.selection?.groupId):undefined;
 return <Theme>{surface==='editor'?<CardEditor api={api} context={context}/>:history?
  <main className="monitor system-history-window">
    <MachineHistory key={history.id} api={api} initial={history.id}/>
  </main>:<App api={api} context={context}/>}</Theme>;
});
