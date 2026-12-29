package evxlsync

import (
	"bytes"
	"encoding/json"
	"fmt"
)

// evxl.app ships each difficulty's categories as a string of nested tuples and
// unpacks it in the browser:
//
//	[[categoryName, color, [[subcategoryName, scenarioCount, color], ...]], ...]
//
// The catalog stores them unpacked, so a sync does the same.

var (
	categoryFields    = []string{"categoryName", "color", "subcategories"}
	subcategoryFields = []string{"subcategoryName", "scenarioCount", "color"}
)

// UnpackCategories returns the entry with every packed categories string
// expanded. Categories that are already lists, and key order, are untouched.
func UnpackCategories(e Entry) (Entry, error) {
	raw, err := mapField(e.Raw, "difficulties", func(difficulties json.RawMessage) (json.RawMessage, error) {
		return mapElements(difficulties, func(difficulty json.RawMessage) (json.RawMessage, error) {
			return mapField(difficulty, "categories", unpackCategories)
		})
	})
	if err != nil {
		return Entry{}, fmt.Errorf("%q: %w", e.Name, err)
	}
	return Entry{Name: e.Name, Raw: raw}, nil
}

func unpackCategories(raw json.RawMessage) (json.RawMessage, error) {
	if !bytes.HasPrefix(raw, []byte(`"`)) {
		return raw, nil
	}
	var packed string
	if err := json.Unmarshal(raw, &packed); err != nil {
		return nil, fmt.Errorf("decode packed categories: %w", err)
	}
	unpacked, err := mapElements(json.RawMessage(packed), func(category json.RawMessage) (json.RawMessage, error) {
		object, err := tupleToObject(category, categoryFields)
		if err != nil {
			return nil, err
		}
		return mapField(object, "subcategories", func(list json.RawMessage) (json.RawMessage, error) {
			return mapElements(list, func(sub json.RawMessage) (json.RawMessage, error) {
				return tupleToObject(sub, subcategoryFields)
			})
		})
	})
	if err != nil {
		return nil, fmt.Errorf("unpack categories: %w", err)
	}
	return unpacked, nil
}

// tupleToObject names a tuple's elements. A tuple of any other length means
// evxl.app changed the packing, so it is refused rather than guessed at.
func tupleToObject(raw json.RawMessage, fields []string) (json.RawMessage, error) {
	var values []json.RawMessage
	if err := json.Unmarshal(raw, &values); err != nil {
		return nil, err
	}
	if len(values) != len(fields) {
		return nil, fmt.Errorf("expected %d values (%v), got %d", len(fields), fields, len(values))
	}
	members := make([]member, len(fields))
	for i, field := range fields {
		members[i] = member{key: field, value: values[i]}
	}
	return joinObject(members)
}

type member struct {
	key   string
	value json.RawMessage
}

// mapElements applies fn to each element of a JSON array.
func mapElements(raw json.RawMessage, fn func(json.RawMessage) (json.RawMessage, error)) (json.RawMessage, error) {
	var items []json.RawMessage
	if err := json.Unmarshal(raw, &items); err != nil {
		return nil, err
	}
	mapped := make([][]byte, len(items))
	for i, item := range items {
		next, err := fn(item)
		if err != nil {
			return nil, err
		}
		mapped[i] = next
	}
	return bytes.Join([][]byte{[]byte("["), bytes.Join(mapped, []byte(",")), []byte("]")}, nil), nil
}

// mapField applies fn to one member of a JSON object, if present, keeping key order.
func mapField(raw json.RawMessage, key string, fn func(json.RawMessage) (json.RawMessage, error)) (json.RawMessage, error) {
	members, err := splitObject(raw)
	if err != nil {
		return nil, err
	}
	for i, m := range members {
		if m.key != key {
			continue
		}
		if members[i].value, err = fn(m.value); err != nil {
			return nil, err
		}
	}
	return joinObject(members)
}

func splitObject(raw json.RawMessage) ([]member, error) {
	dec := json.NewDecoder(bytes.NewReader(raw))
	open, err := dec.Token()
	if err != nil {
		return nil, err
	}
	if open != json.Delim('{') {
		return nil, fmt.Errorf("expected an object, got %v", open)
	}
	var members []member
	for dec.More() {
		key, err := dec.Token()
		if err != nil {
			return nil, err
		}
		var value json.RawMessage
		if err := dec.Decode(&value); err != nil {
			return nil, err
		}
		members = append(members, member{key: key.(string), value: value})
	}
	return members, nil
}

func joinObject(members []member) (json.RawMessage, error) {
	parts := make([][]byte, len(members))
	for i, m := range members {
		key, err := json.Marshal(m.key)
		if err != nil {
			return nil, err
		}
		parts[i] = bytes.Join([][]byte{key, m.value}, []byte(":"))
	}
	return bytes.Join([][]byte{[]byte("{"), bytes.Join(parts, []byte(",")), []byte("}")}, nil), nil
}
