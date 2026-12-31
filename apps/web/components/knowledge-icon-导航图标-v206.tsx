import { House, Library, MessageSquare, Settings2, Sparkles, RefreshCw, X, Trash2 } from 'lucide-react';
const icons = {home:House,library:Library,chat:MessageSquare,settings:Settings2,sparkles:Sparkles,refresh:RefreshCw,close:X,delete:Trash2};
export function KnowledgeIcon({name}:{name:keyof typeof icons}) {
 const Icon=icons[name];
 return <Icon size={18} strokeWidth={1.5} aria-hidden="true"/>;
}
