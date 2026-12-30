#!/usr/bin/env python3
"""PaKaChi hardware probe: standard library only, no network and no installation."""
import ctypes, json, os, platform, re, shutil, subprocess, sys

def memory():
    if sys.platform == "win32":
        class M(ctypes.Structure):
            _fields_=[("length",ctypes.c_ulong),("load",ctypes.c_ulong),("total",ctypes.c_ulonglong),("avail",ctypes.c_ulonglong),("page",ctypes.c_ulonglong),("availpage",ctypes.c_ulonglong),("virtual",ctypes.c_ulonglong),("availvirtual",ctypes.c_ulonglong),("extended",ctypes.c_ulonglong)]
        m=M(); m.length=ctypes.sizeof(m)
        if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m)): return int(m.total)
    if sys.platform=="darwin":
        try:return int(subprocess.run(["sysctl","-n","hw.memsize"],capture_output=True,text=True,timeout=3,check=True).stdout.strip())
        except (OSError,ValueError,subprocess.SubprocessError):return None
    try:
        with open("/proc/meminfo",encoding="ascii") as f:
            for line in f:
                if line.startswith("MemTotal:"):return int(line.split()[1])*1024
    except OSError:pass
    return None

def gpus(signature=False):
    fields="uuid,name,memory.total,driver_version" if signature else "uuid,name,memory.total,memory.free,driver_version"
    try:r=subprocess.run(["nvidia-smi","--query-gpu="+fields,"--format=csv,noheader,nounits"],capture_output=True,text=True,timeout=5,check=True)
    except (OSError,subprocess.SubprocessError):
        if shutil.which('nvidia-smi'):raise
        return []
    out=[]
    for line in r.stdout.splitlines():
        p=[x.strip() for x in line.split(",")]
        if len(p)!=(4 if signature else 5):raise ValueError('Unvollständige NVIDIA-Messung')
        def mib(x):return int(x)*1048576 if re.fullmatch(r"\d+",x) else None
        out.append({"index":len(out),"deviceId":p[0] or None,"vendor":"nvidia","name":p[1],"discrete":True,"unified":False,"vramBytes":mib(p[2]),"freeVramBytes":None if signature else mib(p[3]),"driverVersion":p[3 if signature else 4] or None})
    return out

def dynamic_metrics():
    try:r=subprocess.run(["nvidia-smi","--query-gpu=uuid,name,memory.total,memory.free","--format=csv,noheader,nounits"],capture_output=True,text=True,timeout=5,check=True)
    except (OSError,subprocess.SubprocessError):
        if shutil.which("nvidia-smi"):raise
        return []
    out=[]
    for line in r.stdout.splitlines():
        p=[x.strip() for x in line.split(",")]
        if len(p)!=4 or not re.fullmatch(r"\\d+",p[2]) or not re.fullmatch(r"\\d+",p[3]):raise ValueError("Unvollständige NVIDIA-Metriken")
        total=int(p[2])*1048576; free=int(p[3])*1048576
        if free>total:raise ValueError("Ungültiger VRAM")
        out.append({"key":"|".join(["nvidia",p[1],p[0],str(total)]),"freeVramBytes":free})
    return out

def main():
    if sys.argv[1:]==["--dynamic"]:
        print(json.dumps({"gpus":dynamic_metrics()},separators=(",",":")));return
    signature=sys.argv[1:]==['--signature']; gpu=gpus(signature); ram=memory()
    print(json.dumps({"schema":1,"os":platform.system().lower(),"arch":platform.machine().lower() or "unknown","cpu":platform.processor() or platform.machine() or "unknown","cpuCores":os.cpu_count(),"ramBytes":ram,"gpus":gpu,"supportsCuda":None,"supportsRocm":None,"supportsMetal":sys.platform=="darwin","cpuFlags":[],"warnings":[] if ram is not None else ["Systemspeicher nicht ermittelbar."]},separators=(",",":")))
if __name__=="__main__":main()
