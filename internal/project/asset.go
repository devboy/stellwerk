package project

import (
	"math"
	"slices"
)

func validOriginalFrame(frame *PanelAssetOriginalFrame) bool {
	if frame == nil {
		return true
	}
	if !validSHA256(frame.SourceSHA256) ||
		!finite(frame.SourceSizePx.Width) || !finite(frame.SourceSizePx.Height) ||
		frame.SourceSizePx.Width <= 0 || frame.SourceSizePx.Height <= 0 ||
		math.Trunc(frame.SourceSizePx.Width) != frame.SourceSizePx.Width || math.Trunc(frame.SourceSizePx.Height) != frame.SourceSizePx.Height {
		return false
	}
	crop := frame.CropPx
	if !finite(crop.X) || !finite(crop.Y) || !finite(crop.Width) || !finite(crop.Height) ||
		crop.X < 0 || crop.Y < 0 || crop.Width <= 0 || crop.Height <= 0 ||
		crop.X+crop.Width > frame.SourceSizePx.Width || crop.Y+crop.Height > frame.SourceSizePx.Height {
		return false
	}
	if frame.SourceOrientationDeg != 0 && frame.SourceOrientationDeg != 90 && frame.SourceOrientationDeg != 180 && frame.SourceOrientationDeg != 270 {
		return false
	}
	envelope := frame.EnvelopeMM
	if !finite(envelope.Width) || !finite(envelope.Height) || envelope.Width <= 0 || envelope.Height <= 0 {
		return false
	}
	face := frame.FaceRectMM
	return finite(face.X) && finite(face.Y) && finite(face.Width) && finite(face.Height) &&
		face.X >= 0 && face.Y >= 0 && face.Width > 0 && face.Height > 0 &&
		face.X+face.Width <= envelope.Width && face.Y+face.Height <= envelope.Height
}

func validAsset(a *Asset, allowUnknownSource bool) bool {
	if a == nil {
		return true
	}
	sourceValid := safeURL(a.Source.URL)
	if allowUnknownSource && a.Source == (Source{}) {
		sourceValid = true
	}
	return safeAsset(a.Path) && sourceValid && validPermission(a.Permission) && (a.Registration == "" || a.Registration == AssetRegistrationMapped) && (a.OriginalFrame == nil || allowUnknownSource && validOriginalFrame(a.OriginalFrame))
}

func validPermission(p Permission) bool {
	return p == "" || slices.Contains(p.Values(), p)
}
