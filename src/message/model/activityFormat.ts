import {
  BookMarked,
  BookOpen,
  Code2,
  ExternalLink,
  FileCode,
  FileText,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  List,
  PenLine,
  Search,
  Sparkles,
  Terminal,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

export interface ActivityToolItem {
  id: string;
  type: 'tool-use';
  name: string;
  args: unknown;
  result?: string;
  done: boolean;
  startTime?: number;
  endTime?: number;
}

export interface FormattedAction {
  verb: string;
  badge?: string;
  target?: string;
  detail?: string;
  icon: LucideIcon;
}

const EXPLORE_TOOLS = new Set([
  'read_file',
  'view_file',
  'read_file_range',
  'list_files',
  'ls',
  'grep',
  'file_search',
  'find_files',
  'codebase_context',
  'codebase_related',
]);

const COMMAND_TOOLS = new Set([
  'execute_command',
  'run_command',
  'bash',
  'process_list',
  'list_processes',
  'running_processes',
  'get_processes',
  'ps',
  'process_kill',
  'kill_process',
  'kill',
  'apps_list',
  'mac_sys_metrics',
  'system_command',
  'system_commands_list',
  'port_process_lookup',
  'git_quick_status',
  'docker_stack_check',
]);

const EDIT_TOOLS = new Set([
  'edit_file',
  'write_file',
  'create_file',
  'replace_file_content',
  'patch_file',
]);

const WEB_TOOLS = new Set([
  'web_search',
  'fetch_web_page',
  'browser_navigate',
  'browser_open',
  'open_url',
  'browser_read_page',
  'read_page',
  'browser_extract_feed',
  'extract_feed',
  'browser_feed',
  'http_api_tester',
]);

function fileTarget(args: Record<string, unknown>): string {
  const rawPath = String(args.path || args.file || args.filePath || '');
  return rawPath.split('/').pop() || rawPath || 'file';
}

function verbPair(done: boolean, past: string, present: string): string {
  return done ? past : present;
}

export function formatToolAction(item: ActivityToolItem): FormattedAction {
  const args = (item.args && typeof item.args === 'object' ? item.args : {}) as Record<
    string,
    unknown
  >;
  const { name, done } = item;

  if (name === 'read_file' || name === 'view_file' || name === 'read_file_range') {
    const filename = fileTarget(args);
    const detail =
      args.start_line != null && args.end_line != null
        ? `#L${args.start_line}-${args.end_line}`
        : args.lines != null
          ? `#L${args.lines}`
          : args.range != null
            ? `#L${args.range}`
            : '';
    return {
      verb: verbPair(done, 'Analyzed', 'Analyzing'),
      badge: filename,
      target: filename,
      detail,
      icon: FileText,
    };
  }

  if (name === 'edit_file' || name === 'replace_file_content' || name === 'patch_file') {
    const filename = fileTarget(args);
    return { verb: verbPair(done, 'Edited', 'Editing'), badge: filename, target: filename, icon: FileCode };
  }

  if (name === 'write_file' || name === 'create_file') {
    const filename = fileTarget(args);
    return { verb: verbPair(done, 'Created', 'Creating'), badge: filename, target: filename, icon: Code2 };
  }

  if (name === 'list_files' || name === 'ls') {
    const rawDir = String(args.dir || args.path || '.');
    return {
      verb: verbPair(done, 'Listed', 'Listing'),
      target: rawDir.split('/').filter(Boolean).pop() || rawDir,
      detail: args.pattern ? `(${args.pattern})` : undefined,
      icon: FolderOpen,
    };
  }

  if (name === 'grep' || name === 'file_search' || name === 'find_files') {
    const query = String(args.pattern || args.query || '');
    return { verb: verbPair(done, 'Searched', 'Searching'), target: query ? `"${query}"` : 'codebase', icon: Search };
  }

  if (name === 'codebase_context' || name === 'codebase_related') {
    const query = String(args.query || '');
    return { verb: verbPair(done, 'Explored', 'Exploring'), target: query ? `"${query}"` : 'codebase', icon: Search };
  }

  if (name === 'execute_command' || name === 'run_command' || name === 'bash') {
    const cmd = String(args.cmd || args.command || '');
    return {
      verb: verbPair(done, 'Ran', 'Running'),
      target: cmd ? `${cmd.slice(0, 40)}${cmd.length > 40 ? '…' : ''}` : 'command',
      icon: Terminal,
    };
  }

  if (name === 'web_search') {
    const query = String(args.query || '');
    return { verb: verbPair(done, 'Searched web', 'Searching web'), target: query ? `"${query}"` : '', icon: Globe };
  }

  if (name === 'fetch_web_page' || name === 'browser_navigate' || name === 'browser_open' || name === 'open_url') {
    const url = String(args.url || '');
    const verb = name === 'fetch_web_page' ? verbPair(done, 'Fetched', 'Fetching') : verbPair(done, 'Navigated to', 'Navigating to');
    return { verb, target: url ? url.replace(/^https?:\/\//, '').slice(0, 40) : 'page', icon: Globe };
  }

  if (name === 'browser_read_page' || name === 'read_page') {
    return { verb: verbPair(done, 'Read browser page', 'Reading browser page'), icon: Globe };
  }

  if (name === 'browser_extract_feed' || name === 'extract_feed' || name === 'browser_feed') {
    return { verb: verbPair(done, 'Extracted feed', 'Extracting feed'), icon: Globe };
  }

  if (name === 'wiki_search') {
    const query = String(args.query || '');
    return { verb: verbPair(done, 'Searched wiki', 'Searching wiki'), target: query ? `"${query}"` : '', icon: Search };
  }

  if (name === 'wiki_outline') {
    return { verb: verbPair(done, 'Inspected wiki outline', 'Inspecting wiki outline'), target: String(args.path || args.page || ''), icon: BookMarked };
  }

  if (name === 'wiki_read') {
    const section = typeof args.section === 'string' && args.section ? ` > ${args.section}` : '';
    return { verb: verbPair(done, 'Read wiki', 'Reading wiki'), target: `${String(args.path || args.page || '')}${section}`, icon: BookOpen };
  }

  if (name === 'wiki_write') {
    return { verb: verbPair(done, 'Updated wiki', 'Updating wiki'), target: String(args.path || args.page || ''), icon: PenLine };
  }

  if (name === 'wiki_list') {
    return { verb: verbPair(done, 'Listed wiki', 'Listing wiki'), target: 'pages', icon: List };
  }

  if (name === 'process_list' || name === 'list_processes' || name === 'running_processes' || name === 'get_processes' || name === 'ps') {
    const filter = String(args.filter || args.query || args.name || '').trim();
    const sort = String(args.sort || '').trim().toLowerCase();
    const sortLabel = sort === 'mem' || sort === 'memory' || sort === 'ram' ? 'by memory' : sort === 'cpu' ? 'by CPU' : sort === 'pid' ? 'by PID' : '';
    return {
      verb: verbPair(done, 'Inspected processes', 'Inspecting processes'),
      target: filter ? `"${filter}"` : sortLabel || undefined,
      detail: args.limit ? `top ${args.limit}` : undefined,
      icon: Terminal,
    };
  }

  if (name === 'process_kill' || name === 'kill_process' || name === 'kill') {
    const target = String(args.name || args.process || (args.pid ? `PID ${args.pid}` : '')).trim();
    return { verb: verbPair(done, 'Terminated process', 'Terminating process'), target: target || 'process', icon: Terminal };
  }

  if (name === 'apps_list') {
    return { verb: verbPair(done, 'Listed running apps', 'Listing running apps'), icon: Terminal };
  }

  if (name === 'mac_sys_metrics') {
    return { verb: verbPair(done, 'Checked Mac metrics', 'Checking Mac metrics'), target: 'CPU, RAM & battery', icon: Terminal };
  }

  if (name === 'open_app') {
    return { verb: verbPair(done, 'Launched app', 'Launching app'), target: String(args.name || args.app || '').trim() || 'application', icon: ExternalLink };
  }

  if (name === 'open_grove_window') {
    return { verb: verbPair(done, 'Opened window', 'Opening window'), target: String(args.feature || args.name || args.window || '').trim() || 'Grove', icon: ExternalLink };
  }

  if (name === 'image_generate' || name === 'generate_image' || name === 'create_image') {
    const prompt = String(args.prompt || args.description || '').trim();
    const mpx = args.megapixels ? `${args.megapixels} Mpx` : '0.35 Mpx';
    const profile = String(args.profile || '4-step');
    return {
      verb: verbPair(done, 'Generated image', 'Generating image'),
      target: prompt ? `« ${prompt.slice(0, 44)} »` : 'Image Studio',
      detail: `${mpx} · ${profile}`,
      icon: ImageIcon,
    };
  }

  if (name === 'image_upscale' || name === 'upscale_image' || name === 'hires_image') {
    const mode = String(args.mode || 'hires');
    const detail =
      mode === 'hd'
        ? `${args.megapixels ?? 1.05} Mpx HD`
        : `Hires Pass ${args.scale ?? 1.5}×`;
    return {
      verb: verbPair(done, 'Upscaled image', 'Upscaling image'),
      target: args.seed ? `seed ${args.seed}` : 'last draft',
      detail,
      icon: Sparkles,
    };
  }

  if (name === 'image_studio_status') {
    return {
      verb: verbPair(done, 'Checked Image Studio', 'Checking Image Studio'),
      target: 'models & ComfyUI',
      icon: ImageIcon,
    };
  }

  const rawTarget = Object.values(args)
    .filter((v) => typeof v === 'string' && v.length > 0)
    .join(' ');
  return {
    verb: name.replace(/_/g, ' '),
    target: rawTarget ? `« ${rawTarget.slice(0, 40)} »` : undefined,
    icon: Wrench,
  };
}

export function formatWorkedDuration(seconds: number): string {
  const s = Math.max(1, Math.round(seconds));
  if (s < 60) return `Worked for ${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem > 0 ? `Worked for ${m}m ${rem}s` : `Worked for ${m}m`;
}

export function summarizeToolGroupHeadline(
  items: Array<{ name: string; done: boolean; args?: unknown }>
): string {
  if (items.length === 0) return 'Activity';
  const allDone = items.every((i) => i.done);
  const parts: string[] = [];

  if (items.some((i) => EXPLORE_TOOLS.has(i.name))) parts.push(allDone ? 'explored files' : 'exploring files');
  if (items.some((i) => COMMAND_TOOLS.has(i.name))) parts.push(allDone ? 'ran commands' : 'running commands');
  if (items.some((i) => EDIT_TOOLS.has(i.name))) parts.push(allDone ? 'edited files' : 'editing files');
  if (items.some((i) => WEB_TOOLS.has(i.name))) parts.push(allDone ? 'searched web' : 'searching web');
  if (items.some((i) => i.name.startsWith('wiki_') || i.name.startsWith('vault_'))) {
    parts.push(allDone ? 'consulted wiki' : 'consulting wiki');
  }

  if (parts.length === 0) {
    return `${allDone ? 'Ran' : 'Running'} ${items.length} tool${items.length > 1 ? 's' : ''}`;
  }
  const joined = parts.join(', ');
  return joined.charAt(0).toUpperCase() + joined.slice(1);
}
