# Imprint service

Service to retrieve ACDH imprint text as HTML or Markdown.

## How to use

Request the imprint for a service by providing the id of its Redmine service issue to
`https://imprint.acdh.oeaw.ac.at/services/:service-id/imprint`.

Example:

```bash
curl "https://imprint.acdh.oeaw.ac.at/services/21966/imprint"
```

To get the default imprint text not tied to a service, request
`https://imprint.acdh.oeaw.ac.at/imprint`.

Example:

```bash
curl "https://imprint.acdh.oeaw.ac.at/imprint"
```

By default, the service returns the imprint text as HTML in English.

### Options

The following options can be set via URL query string:

- `format: "html" | "markdown" | "xhtml"`: Request the imprint text as either "html", "xhtml" or
  "markdown". Default: "html". Example:
  `https://imprint.acdh.oeaw.ac.at/services/21966/imprint?format=markdown`
- `locale: "de" | "en"`: Request the imprint text in either German ("de") or English ("en").
  Default: "en". Example: `https://imprint.acdh.oeaw.ac.at/services/21966/imprint?locale=de`

### Errors

Errors respond with a JSON body with a `code` and a human-readable `message`:

```json
{ "code": "service_not_found", "message": "Service not found" }
```

| Code                     | Status | Description                                          |
| ------------------------ | ------ | ---------------------------------------------------- |
| `validation_error`       | 400    | Invalid path or query parameters, listed in `issues` |
| `invalid_service_config` | 400    | Invalid "ImprintParams" in the Redmine service issue |
| `not_found`              | 404    | Unknown route                                        |
| `service_not_found`      | 404    | Redmine service issue does not exist                 |
| `method_not_allowed`     | 405    | Only `GET` and `HEAD` are supported                  |
| `upstream_error`         | 502    | The Redmine API responded with an error              |
| `upstream_unavailable`   | 502    | The Redmine API is unreachable                       |
| `upstream_timeout`       | 504    | The Redmine API did not respond in time              |
| `internal_error`         | 500    | Unexpected error                                     |

`validation_error` lists every invalid value:

```json
{
	"code": "validation_error",
	"message": "Invalid request parameters",
	"issues": [
		{
			"in": "query",
			"name": "format",
			"message": "Invalid type: Expected (\"html\" | \"markdown\" | \"xhtml\") but received \"pdf\""
		}
	]
}
```

### Healthchecks

- `/health/live`: Liveness, responds with `{"status":"ok"}` while the service is running.
- `/health/ready`: Readiness, additionally checks that the Redmine API is reachable, and responds
  with status 503 when it is not.

### Deprecated routes

The following routes still work, but respond with `Deprecation` and `Link` headers pointing to
their replacement, and will be removed in the future:

- `/:service-id`: Use `/services/:service-id/imprint` instead.
- `/:service-id?redmine=disabled`: Use `/imprint` instead.
- `/`: Use `/health/ready` instead.

### Custom text

Custom text for "copyright notice", "matomo notice", "project nature", "responsible persons", and
"website-aim" can be provided via the "ImprintParams" custom YAML field in the Redmine service
issue. Note: To use line-breaks in YAML, mark the text block with a
["literal block style"](https://yaml-multiline.info/) indicator `|-`.

## How to run locally

Prerequisites:

- [Bun v1](https://bun.com/docs)

Set required environment variables in `.env`:

```bash
cp .env.example .env
```

Run a development server at <http://localhost:3000>:

```bash
bun run dev
```
