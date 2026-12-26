package project

import (
	"fmt"
)

// epsilon is what two places in a row may differ by before it counts.
const epsilon = 1e-6

// Issue is a defect of how the rack is filled. It does not make a project invalid: an imported rack can be repaired.
type Issue struct {
	// Key names the defect by what it concerns, so that a smaller one of the same kind is not a new one.
	Key     string
	Message string
	// Severity grows with how bad it is, in HP, millimetres or cases.
	Severity float64
}

type issueList struct {
	list []Issue
	at   map[string]int
}

func (l *issueList) add(key, message string, severity float64) {
	if i, known := l.at[key]; known {
		l.list[i].Severity += severity
		return
	}
	l.at[key] = len(l.list)
	l.list = append(l.list, Issue{key, message, severity})
}

// Issues finds the defects of a snapshot: modules outside their row, of another format, too tall, over each other or
// without a place.
func Issues(p Project) []Issue {
	definitions := map[string]Definition{}
	for _, d := range p.Definitions {
		definitions[d.ID] = d
	}
	instances := map[string]Instance{}
	for _, i := range p.Instances {
		instances[i.ID] = i
	}
	rows := map[string]Row{}
	for _, r := range p.Case.Rows {
		rows[r.ID] = r
	}
	type span struct {
		id         string
		start, end float64
	}
	found := &issueList{at: map[string]int{}}
	plain := func(message string, severity float64) { found.add(message, message, severity) }
	placed, spans, widths := map[string]bool{}, map[string][]span{}, map[string]float64{}
	for _, x := range p.Case.Placements {
		instance, known := instances[x.InstanceID]
		row, inRow := rows[x.RowID]
		if known && inRow {
			widths[row.ID] += definitions[instance.DefinitionID].HP
		}
		if placed[x.InstanceID] {
			plain("instance "+x.InstanceID+" has multiple placements", 1)
			continue
		}
		placed[x.InstanceID] = true
		if !known || !inRow {
			plain("placement references missing instance or row", 1)
			continue
		}
		definition := definitions[instance.DefinitionID]
		end := x.XHP + definition.HP
		outside := "instance " + x.InstanceID + " is outside row " + row.ID
		if !finite(x.XHP) || x.XHP < 0 {
			plain(outside, max(1, -x.XHP))
		}
		if end > row.CapacityHP+epsilon {
			plain(outside, end-row.CapacityHP)
		}
		if format := definition.Format(); format != row.Format {
			plain("instance "+x.InstanceID+" is "+PanelFormatNames[format]+" and row "+row.ID+" takes "+PanelFormatNames[row.Format], 1)
		} else if definition.PanelHeightMM > row.PitchMM+epsilon {
			plain("instance "+x.InstanceID+" panel height exceeds row "+row.ID+" pitch", definition.PanelHeightMM-row.PitchMM)
		}
		spans[row.ID] = append(spans[row.ID], span{x.InstanceID, x.XHP, end})
	}
	for _, i := range p.Instances {
		if i.Status == StatusOwned && !placed[i.ID] {
			plain("instance "+i.ID+" has no placement", 1)
		}
	}
	for _, row := range p.Case.Rows {
		if total := widths[row.ID]; total > row.CapacityHP+epsilon {
			// The key must not name the total: a row made less full would count as a new problem.
			found.add("row "+row.ID+" module widths exceed its capacity",
				fmt.Sprintf("row %s module widths sum to %.4g HP, exceeding %.4g HP capacity", row.ID, total, row.CapacityHP), total-row.CapacityHP)
		}
		for i, a := range spans[row.ID] {
			for _, b := range spans[row.ID][i+1:] {
				overlap := min(a.end, b.end) - max(a.start, b.start)
				if overlap <= epsilon {
					continue
				}
				first, second := a.id, b.id
				if second < first {
					first, second = second, first
				}
				found.add(fmt.Sprintf("instances %s and %s overlap in row %s", first, second, row.ID),
					fmt.Sprintf("instances %s and %s overlap in row %s", a.id, b.id, row.ID), overlap)
			}
		}
	}
	return found.list
}

// PlacementIssues says what is wrong with how the rack is filled.
func PlacementIssues(p Project) []string { return messages(Issues(p)) }

func messages(issues []Issue) []string {
	said := make([]string, len(issues))
	for i, issue := range issues {
		said[i] = issue.Message
	}
	return said
}

// severities is what later states of a rack are held against.
func severities(issues []Issue) map[string]float64 {
	known := make(map[string]float64, len(issues))
	for _, issue := range issues {
		known[issue.Key] = issue.Severity
	}
	return known
}

// worsened gives the first defect that is new or worse than it was.
func worsened(before map[string]float64, next []Issue) (Issue, bool) {
	for _, issue := range next {
		if issue.Severity > before[issue.Key]+epsilon {
			return issue, true
		}
	}
	return Issue{}, false
}
