"""Runs one of our scripts inside Blender and keeps what it prints. Started by blender.mjs, not by hand."""
import os, runpy, sys, traceback, warnings
warnings.simplefilter('ignore', DeprecationWarning)
log, script, *rest = sys.argv[sys.argv.index('--')+1:]
sys.stdout = sys.stderr = open(log, 'w', buffering=1, encoding='utf-8')
sys.path.insert(0, os.path.dirname(script)); sys.argv = [script, *rest]
try: runpy.run_path(script, run_name='__main__')
except SystemExit: raise
except BaseException: traceback.print_exc(); sys.stdout.flush(); os._exit(1)
sys.stdout.flush()
