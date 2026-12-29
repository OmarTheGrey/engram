// What a process and everything it starts costs, read from outside it (card
// GV59b): on Windows a job object holds the tree, and the system keeps its
// processor time, the bytes it reads and writes, how many processes it had
// and the most memory it held. Nothing is loaded into the process measured,
// so the samples that are timed are the samples that are costed. One
// PowerShell process answers for the whole run. Elsewhere there is no meter
// and each figure is said to be missing, never guessed.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

export interface Usage {
  cpu_ms: number;
  processes: number;
  /** Of those, how many are still running. */
  active: number;
  read_bytes: number;
  written_bytes: number;
  /** The first process's peak working set. */
  peak_bytes: number;
  /** The most memory the tree had committed at once. */
  tree_peak_bytes: number;
}

export interface Tracked {
  read(): Promise<Usage | undefined>;
  close(): void;
}
export interface Meter {
  /** Why there are no figures, when there are none. */
  missing?: string;
  track(pid: number): Tracked;
  close(): void;
}

/** One line in, one line out: `open <n> <pid>`, `read <n>`, `close <n>`. */
const JOBS_CS = `
using System; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class EngramJobs {
  [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr CreateJobObjectW(IntPtr a, IntPtr n);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool AssignProcessToJobObject(IntPtr j, IntPtr p);
  [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr OpenProcess(int a, bool i, int p);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool QueryInformationJobObject(IntPtr j, int c, IntPtr b, int l, IntPtr r);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("psapi.dll", SetLastError=true)] static extern bool GetProcessMemoryInfo(IntPtr p, IntPtr b, int l);
  static string Read(IntPtr job, IntPtr process) {
    IntPtr b = Marshal.AllocHGlobal(256);
    try {
      if (!QueryInformationJobObject(job, 8, b, 96, IntPtr.Zero)) return "error " + Marshal.GetLastWin32Error();
      long cpu = Marshal.ReadInt64(b, 0) + Marshal.ReadInt64(b, 8);
      int processes = Marshal.ReadInt32(b, 36), active = Marshal.ReadInt32(b, 40);
      long read = Marshal.ReadInt64(b, 72), written = Marshal.ReadInt64(b, 80);
      if (!QueryInformationJobObject(job, 9, b, 144, IntPtr.Zero)) return "error " + Marshal.GetLastWin32Error();
      long tree = Marshal.ReadInt64(b, 136);
      Marshal.WriteInt32(b, 0, 72);
      long peak = GetProcessMemoryInfo(process, b, 72) ? Marshal.ReadInt64(b, 8) : 0;
      return "ok " + cpu + " " + processes + " " + read + " " + written + " " + peak + " " + tree + " " + active;
    } finally { Marshal.FreeHGlobal(b); }
  }
  public static void Run() {
    var jobs = new Dictionary<string, IntPtr[]>(); string line;
    while ((line = Console.In.ReadLine()) != null) {
      string[] w = line.Split(' '); string said = "ok";
      if (w[0] == "open") {
        IntPtr p = OpenProcess(0x1511, false, int.Parse(w[2]));
        IntPtr j = CreateJobObjectW(IntPtr.Zero, IntPtr.Zero);
        if (p == IntPtr.Zero || !AssignProcessToJobObject(j, p)) said = "error " + Marshal.GetLastWin32Error();
        jobs[w[1]] = new IntPtr[] { j, p };
      } else if (jobs.ContainsKey(w[1])) {
        IntPtr[] of = jobs[w[1]];
        if (w[0] == "read") said = Read(of[0], of[1]);
        else { CloseHandle(of[0]); CloseHandle(of[1]); jobs.Remove(w[1]); }
      } else said = "error unknown";
      Console.Out.WriteLine(said); Console.Out.Flush();
    }
  }
}`;

const none = (missing: string): Meter => ({
  missing,
  track: () => ({ read: async () => undefined, close: () => undefined }),
  close: () => undefined,
});

/** Starts the meter; on a system without one, a meter that says so. */
export async function startMeter(): Promise<Meter> {
  if (process.platform !== "win32")
    return none(`no meter is built for ${process.platform}: a job object is Windows' own`);
  const script = `$ErrorActionPreference='Stop'; Add-Type -TypeDefinition @'\n${JOBS_CS}\n'@; [Console]::Out.WriteLine('ready'); [EngramJobs]::Run()`;
  const child = spawn(
    "powershell.exe",
    [
      ...["-NoProfile", "-NonInteractive", "-EncodedCommand"],
      Buffer.from(script, "utf16le").toString("base64"),
    ],
    { stdio: ["pipe", "pipe", "ignore"], windowsHide: true },
  );
  const waiting: ((line: string) => void)[] = [];
  createInterface({ input: child.stdout }).on("line", (l) => waiting.shift()?.(l));
  const ended = new Promise<string>((done) => child.once("exit", () => done("error ended")));
  const next = () => Promise.race([new Promise<string>((done) => waiting.push(done)), ended]);
  const first = await next();
  if (first !== "ready") return none(`the meter did not start: ${first}`);
  child.stdin.on("error", () => undefined);
  const ask = (line: string) => {
    const answer = next();
    child.stdin.write(`${line}\n`);
    return answer;
  };
  let n = 0;
  return {
    track(pid) {
      const id = ++n;
      const opened = ask(`open ${id} ${pid}`);
      return {
        async read() {
          if ((await opened) !== "ok") return undefined;
          const [ok, ...of] = (await ask(`read ${id}`)).split(" ");
          if (ok !== "ok") return undefined;
          const [cpu = 0, processes = 0, read = 0, written = 0, peak = 0, tree = 0, active = 0] =
            of.map(Number);
          return {
            // The system counts in 100 ns.
            cpu_ms: cpu / 1e4,
            ...{ processes, active },
            read_bytes: read,
            written_bytes: written,
            peak_bytes: peak,
            tree_peak_bytes: tree,
          };
        },
        close: () => void ask(`close ${id}`),
      };
    },
    close: () => {
      child.stdin.end();
    },
  };
}
