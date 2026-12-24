"""Lets Cycles use the graphics card when there is one."""
import bpy
def use_card():
    s=bpy.context.scene; s.render.engine='CYCLES'; p=bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX','CUDA','METAL','HIP'):
        try: p.compute_device_type=kind; p.get_devices()
        except TypeError: continue
        on=[d for d in p.devices if d.type==kind]
        if on:
            for d in p.devices: d.use=d.type==kind
            s.cycles.device='GPU'; return kind
    s.cycles.device='CPU'; return 'CPU'
