export interface OrderBinding {
  readonly active: boolean;
  cancel(): void;
  dispose(): void;
}
export function bindPointerOrder(list: HTMLElement,
  move: (from:string,to:string,after:boolean,keyboard?:boolean)=>boolean,
  disabled?:()=>boolean,onCancel?:(id:string)=>void):OrderBinding;
