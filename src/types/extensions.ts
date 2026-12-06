export interface BrowserAction {
  id: string;
  label: string | ((ctx: FileContextActionContext) => string);
  description?: string;
  icon?: string;
  keywords?: string[];
  handler?: (ctx: Record<string, any>) => void | Promise<void>;
  [key: string]: any;
}

export interface FileContextActionContext {
  path?: string;
  paths?: string[];
  [key: string]: any;
}

export interface FileContextAction {
  id: string;
  label: string | ((ctx: any) => string);
  description?: string;
  extensions?: string[];
  handler?: (ctx: FileContextActionContext) => void | Promise<void>;
  [key: string]: any;
}

export interface FileContextActionEntry {
  id: string;
  action: FileContextAction;
  [key: string]: any;
}

export interface GroveExtension {
  id: string;
  name: string;
  description?: string;
  version?: string;
  [key: string]: any;
}
