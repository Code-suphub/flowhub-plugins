import { Icon } from "./Icon";
import './disclosure-chevron.css';

/** 固定图标槽位，菜单文字和展开指示共用按钮的垂直中心。 */
export function DisclosureChevron(){
  return <Icon name="chevronDown" size={12} className="fh-disclosure-chevron" />;
}
