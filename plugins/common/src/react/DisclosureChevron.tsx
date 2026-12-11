import './disclosure-chevron.css';

/** 固定图标槽位，菜单文字和展开指示共用按钮的垂直中心。 */
export function DisclosureChevron(){
  return <svg className="fh-disclosure-chevron" aria-hidden="true" width="12" height="12"
    viewBox="0 0 16 16" fill="none">
    <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
}
