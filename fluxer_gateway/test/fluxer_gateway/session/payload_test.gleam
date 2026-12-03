// SPDX-License-Identifier: AGPL-3.0-or-later

import fluxer_gateway/core/raw_json
import fluxer_gateway/session/payload
import gleam/bit_array
import gleam/list
import gleeunit/should

fn raw(text: String) -> raw_json.RawJson {
  raw_json.wrap(bit_array.from_string(text))
}

fn text(value: raw_json.RawJson) -> String {
  let assert Ok(text) = bit_array.to_string(raw_json.to_bits(value))
  text
}

pub fn discord_guild_lifts_the_guild_record_test() {
  let body =
    payload.discord_guild(raw(
      "{\"unavailable\":false,\"id\":\"1\",\"properties\":{\"id\":\"1\",\"name\":\"g\",\"owner_id\":\"2\"},\"members\":[]}",
    ))
  let assert Ok(fields) = raw_json.fields(body)
  list.map(fields, fn(field) { field.0 })
  |> should.equal([
    "name", "owner_id", "premium_tier", "premium_progress_bar_enabled",
    "preferred_locale", "large", "stage_instances", "guild_scheduled_events",
    "unavailable", "id", "properties", "members",
  ])
  payload.discord_guild(body) |> text |> should.equal(text(body))
}

pub fn discord_guild_writes_each_key_once_test() {
  let body =
    payload.discord_guild(raw(
      "{\"id\":\"1\",\"properties\":{\"id\":\"1\",\"premium_tier\":2}}",
    ))
  let assert Ok(fields) = raw_json.fields(body)
  list.filter(fields, fn(field) { field.0 == "premium_tier" })
  |> list.map(fn(field) { text(field.1) })
  |> should.equal(["2"])
  list.filter(fields, fn(field) { field.0 == "id" })
  |> list.length
  |> should.equal(1)
}
