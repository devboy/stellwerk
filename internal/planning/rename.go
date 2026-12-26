package planning

import "github.com/devboy/stellwerk/internal/project"

// Renamed is the list after racks were rewritten without changing how they are built, as when their modules get other
// names. A build noted for a rack as it was before is noted as that rack is now, so that it is not reported as changed.
// before and after hold the same racks in the same order.
func (w PlanningWorkspace) Renamed(before, after []project.Project) PlanningWorkspace {
	if w.RealRack == nil {
		return w
	}
	now := map[string]string{}
	for i := range before {
		now[buildOf(before[i])] = buildOf(after[i])
	}
	real := *w.RealRack
	if build, known := now[real.LockedBuild]; known {
		real.LockedBuild = build
	}
	if build, known := now[real.EarlierBuild]; known {
		real.EarlierBuild = build
	}
	w.RealRack = &real
	return w
}
