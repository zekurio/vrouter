package gateway

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"net/http"
	"regexp"
	"sort"
	"strings"
	"time"
)

type modelAlias struct {
	Name  string `json:"name"`
	Alias string `json:"alias"`
}
type modelPolicy struct {
	Excluded map[string][]string     `json:"excluded-models"`
	Aliases  map[string][]modelAlias `json:"model-alias"`
}
type managedModel struct {
	Model

	Enabled  bool   `json:"enabled"`
	Alias    string `json:"alias"`
	ReadOnly string `json:"readOnly,omitempty"`
}
type modelSettings struct {
	Models   []managedModel `json:"models"`
	Revision string         `json:"revision"`
}
type modelChange struct {
	ID       string `json:"id"`
	Provider string `json:"provider"`
	Enabled  *bool  `json:"enabled"`
	Alias    string `json:"alias"`
}

func policyRevision(p modelPolicy) string {
	data, _ := json.Marshal(p)
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func policyChannel(provider string) string {
	switch provider {
	case "codex", "claude":
		return provider
	}
	return ""
}
func modelKey(provider, id string) string { return provider + "\x00" + id }

// wildcardMatches reports whether an ID matches a pattern in which * stands
// for any text. Case does not matter.
func wildcardMatches(pattern, id string) bool {
	pattern, id = strings.ToLower(strings.TrimSpace(pattern)), strings.ToLower(id)
	first, rest, wild := strings.Cut(pattern, "*")
	id, ok := strings.CutPrefix(id, first)
	if !ok || !wild {
		return ok && id == ""
	}
	// Each part between two stars takes its earliest match, which leaves the
	// most text for the parts after it. The last part has to end the ID.
	for {
		part, next, more := strings.Cut(rest, "*")
		if !more {
			return strings.HasSuffix(id, part)
		}
		at := strings.Index(id, part)
		if at < 0 {
			return false
		}
		id, rest = id[at+len(part):], next
	}
}

func excludedModel(p modelPolicy, channel, id string) (bool, bool) {
	excluded, wildcard := false, false
	for _, pattern := range p.Excluded[channel] {
		if wildcardMatches(pattern, id) {
			excluded = true
			wildcard = wildcard || strings.Contains(pattern, "*")
		}
	}
	return excluded, wildcard
}

// readModelSettings lists the models of the usable accounts with their
// settings.
func (s *server) readModelSettings(ctx context.Context) (modelSettings, modelPolicy, error) {
	// Stay inside the dashboard's own request timeout when a provider stalls.
	ctx, cancel := context.WithTimeout(ctx, 12*time.Second)
	defer cancel()
	p := s.store.snapshot().Policy
	result := modelSettings{Models: []managedModel{}, Revision: policyRevision(p)}
	models, err := s.rawModels(ctx)
	rows := map[string]Model{}
	for _, m := range models {
		rows[modelKey(m.Provider, m.ID)] = m
	}
	// Hidden/renamed models remain editable even when no account advertises them.
	for _, name := range []string{"codex", "claude"} {
		channel := policyChannel(name)
		ids := append([]string{}, p.Excluded[channel]...)
		for _, a := range p.Aliases[channel] {
			ids = append(ids, a.Name)
		}
		for _, id := range ids {
			key := modelKey(name, id)
			if _, ok := rows[key]; !ok {
				rows[key] = Model{ID: id, Name: id, Provider: name}
			}
		}
	}
	for _, m := range rows {
		blocked, wildcard := excludedModel(p, policyChannel(m.Provider), m.ID)
		row := managedModel{Model: m, Enabled: !blocked}
		if wildcard {
			row.ReadOnly = "Excluded by a wildcard policy"
		}
		for _, a := range p.Aliases[policyChannel(m.Provider)] {
			if a.Name == m.ID {
				row.Alias = a.Alias
			}
		}
		result.Models = append(result.Models, row)
	}
	sort.Slice(result.Models, func(i, j int) bool {
		return modelKey(result.Models[i].Provider, result.Models[i].ID) < modelKey(result.Models[j].Provider, result.Models[j].ID)
	})
	return result, p, err
}

func (s *server) getModelSettings(w http.ResponseWriter, r *http.Request) {
	s.modelMu.Lock()
	defer s.modelMu.Unlock()
	settings, _, err := s.readModelSettings(r.Context())
	if err != nil {
		writeJSON(w, 502, map[string]string{"error": "Could not load all provider catalogs. Refresh or reconnect unavailable accounts."})
		return
	}
	writeJSON(w, 200, settings)
}

var aliasID = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$`)

func (s *server) putModelSettings(w http.ResponseWriter, r *http.Request) {
	var input struct {
		Revision string        `json:"revision"`
		Models   []modelChange `json:"models"`
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 256<<10))
	decoder.DisallowUnknownFields()
	if decoder.Decode(&input) != nil || decoder.Decode(&struct{}{}) != io.EOF || len(input.Models) == 0 || len(input.Models) > 1000 {
		writeJSON(w, 400, map[string]string{"error": "Invalid model changes"})
		return
	}
	s.modelMu.Lock()
	defer s.modelMu.Unlock()
	settings, p, err := s.readModelSettings(r.Context())
	if err != nil {
		writeJSON(w, 502, map[string]string{"error": "Could not load provider catalogs"})
		return
	}
	if input.Revision != settings.Revision {
		writeJSON(w, 409, map[string]string{"error": "Model settings changed. Reload before saving."})
		return
	}
	next, patch, err := applyModelChanges(settings, p, input.Models)
	if err != nil {
		writeJSON(w, 400, map[string]string{"error": err.Error()})
		return
	}
	err = s.store.update(func(d *diskState) error {
		maps.Copy(d.Policy.Excluded, patch.Excluded)
		maps.Copy(d.Policy.Aliases, patch.Aliases)
		return nil
	})
	if err != nil {
		writeJSON(w, 500, map[string]string{"error": "Could not save model settings"})
		return
	}
	writeJSON(w, 200, next)
}

func applyModelChanges(settings modelSettings, p modelPolicy, changes []modelChange) (modelSettings, modelPolicy, error) {
	// Clone policy so failed validation cannot mutate a caller's snapshot.
	nextPolicy := storeClonePolicy(p)
	result := modelSettings{Models: append([]managedModel(nil), settings.Models...)}
	indices := map[string]int{}
	for i, m := range result.Models {
		indices[modelKey(m.Provider, m.ID)] = i
	}
	seen := map[string]bool{}
	touched := map[string]bool{}
	for _, change := range changes {
		key := modelKey(change.Provider, change.ID)
		i, exists := indices[key]
		if !exists || seen[key] || change.Enabled == nil {
			return result, p, fmt.Errorf("Unknown, duplicate, or incomplete model change: %s", change.ID)
		}
		seen[key] = true
		row := &result.Models[i]
		if row.ReadOnly != "" {
			return result, p, fmt.Errorf("%s: %s", row.ID, row.ReadOnly)
		}
		alias := strings.TrimSpace(change.Alias)
		if alias == row.ID {
			alias = ""
		}
		if alias != "" && !aliasID.MatchString(alias) {
			return result, p, errors.New("Aliases must start with a letter or number, use letters, numbers, dots, dashes or underscores, and be at most 128 characters.")
		}
		row.Enabled, row.Alias = *change.Enabled, alias
		channel := policyChannel(row.Provider)
		touched[channel] = true
		policySetModel(nextPolicy, channel, *row)
	}
	if err := modelAliasConflict(result.Models); err != nil {
		return result, p, err
	}
	result.Revision = policyRevision(nextPolicy)
	patch := modelPolicy{Excluded: map[string][]string{}, Aliases: map[string][]modelAlias{}}
	for channel := range touched {
		patch.Excluded[channel] = nextPolicy.Excluded[channel]
		patch.Aliases[channel] = nextPolicy.Aliases[channel]
	}
	return result, patch, nil
}

// policySetModel replaces a model's exclusion and alias in a channel policy.
func policySetModel(p modelPolicy, channel string, row managedModel) {
	excluded := []string{}
	for _, id := range p.Excluded[channel] {
		if !strings.EqualFold(id, row.ID) {
			excluded = append(excluded, id)
		}
	}
	if !row.Enabled {
		excluded = append(excluded, row.ID)
	}
	p.Excluded[channel] = excluded
	aliases := []modelAlias{}
	for _, a := range p.Aliases[channel] {
		if !strings.EqualFold(a.Name, row.ID) {
			aliases = append(aliases, a)
		}
	}
	if row.Alias != "" {
		aliases = append(aliases, modelAlias{Name: row.ID, Alias: row.Alias})
	}
	p.Aliases[channel] = aliases
}

// modelAliasConflict reserves native IDs too: an alias must never shadow
// another model or alias.
func modelAliasConflict(models []managedModel) error {
	owners := map[string]string{}
	for _, m := range models {
		owners[strings.ToLower(m.ID)] = m.ID
	}
	for _, m := range models {
		if m.Alias == "" {
			continue
		}
		key := strings.ToLower(m.Alias)
		if owner, exists := owners[key]; exists && owner != m.ID {
			return fmt.Errorf("Alias %q conflicts with another model ID or alias.", m.Alias)
		}
		owners[key] = m.ID
	}
	return nil
}
