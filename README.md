# WiselyCAD

WiselyCAD is a browser CAD editor for direct modeling of mechanical solids.
One world unit is one millimeter.
The solid lives in OpenCascade.
The viewport mesh is only a tessellation of that solid.

![Four mounting holes in a 120 by 80 by 10 mm plate](docs/editor.png)

## Run it locally

Start Postgres and MinIO.

```bash
docker compose up -d
```

Postgres is published on port 5433 so it does not collide with a Postgres already bound to 5432.
MinIO is on port 9000, with the bucket `minicad`.
The API talks to that bucket when `Storage__Provider` is `S3`.

```bash
cd backend
ASPNETCORE_ENVIRONMENT=Development \
  Storage__Provider=S3 \
  Storage__ServiceUrl=http://127.0.0.1:9000 \
  Storage__Bucket=minicad \
  Storage__AccessKey=minicad \
  Storage__SecretKey=minicad-secret \
  dotnet run --project MiniCAD.Api --urls http://127.0.0.1:5080
```

Use `~/.dotnet/dotnet` when the SDK is installed in the home directory and `dotnet` is not on `PATH`.
The development connection string uses host `localhost`, port `5433`, database `minicad`, and password `minicad`.

```bash
cd frontend
npm install
npm run dev
```

Open http://127.0.0.1:5173/.
The dev server proxies `/api` to http://127.0.0.1:5080.
`docker compose --profile app up --build` also starts the API and the nginx editor.
That editor is at http://127.0.0.1:8080/ and the API is at http://127.0.0.1:5082/.
`Storage__PublicUrl` rewrites presigned links to http://127.0.0.1:9000 so the browser can download them.
Swagger is at http://127.0.0.1:5080/swagger.

The first editor request asks `POST /api/dev/session` for a development JWT.
That route exists only when `Auth__AllowDevSession` is true, which the Development settings turn on.
Set `VITE_CLERK_PUBLISHABLE_KEY` to replace that local sign-in with Clerk's sign-in screen.
Set `Auth__ClerkAuthority` to the Clerk issuer, and `Auth__ClerkAudience` when the token has an audience.
The API accepts either the development token or a Clerk token, and it creates the user row from the `sub` claim on the first authenticated call.

## How a model moves through the system

```mermaid
flowchart LR
  subgraph browser [Browser]
    UI[Toolbar tree properties]
    Store[Zustand document]
    View[Three.js viewport]
    Worker[OpenCascade worker]
  end
  subgraph api [ASP.NET Core API]
    Projects[Project endpoints]
    Auth[JWT and ownership]
  end
  subgraph data [Local data]
    PG[(PostgreSQL)]
    S3[(MinIO bucket)]
  end
  UI --> Store
  Store --> Worker
  Worker --> Store
  Store --> View
  Store -->|JSON document| Projects
  Auth --> Projects
  Projects --> PG
  Projects --> S3
  S3 -->|presigned GET| Store
```

The editor keeps a shape tree, not a triangle soup.
A primitive node stores dimensions.
Changing a dimension keeps an upright solid's gap above the work plane, and a rotated solid stays where it is.
Leaving a dimension field without editing it keeps the stored number, including digits past the two shown decimals.
A cylinder, cone, or sphere that is stretched unevenly also stores that scale on the node.
A boolean node stores the operation plus each operand's position and rotation.
After a boolean, the part position is the center of the result, and the operands are stored relative to that center.
A reference node stores an imported STL mesh and is never sent into a boolean.
A reference turned on more than one axis exports in the same orientation shown in the viewport.
A cylinder turned on two axes cuts along the axis shown in the viewport.
Subtracting a tool that removes the whole part reports that, and leaves both solids in place.
A file that cannot be imported or exported is reported in the status bar and leaves the project save state alone.
A saved reference is rejected when a triangle index is outside that mesh.
A project with every solid deleted reopens as an empty scene.
The worker owns one OpenCascade instance and runs one job at a time.
A successful boolean must change the volume by more than 0.05 mm³ in the expected direction, or the editor keeps the previous solid and shows the error.
Moving that solid clears the message when its mesh still matches the solid.
Undo stores a snapshot of the shape tree.
It does not try to invert the boolean.
Save posts the tree and the transforms.
If the project service cannot be reached, the status bar says so and the model stays on this computer.
Rotation is entered in degrees and is applied when the solid is exported or combined.
Meshes are rebuilt after a project is opened.
Versions are immutable.
Restore copies an old object to a new key and appends a new version.
A restore or download is rejected when the stored bytes are missing or their checksum does not match the version.

## Local machines and the described cloud

```mermaid
flowchart TB
  subgraph local [Docker Compose on this machine]
    FE[Vite or nginx]
    API1[API published on 5082]
    PG1[(Postgres 16)]
    M1[(MinIO)]
    FE --> API1
    API1 --> PG1
    API1 --> M1
  end
  subgraph cloud [Terraform description only]
    ECS[ECS Fargate API]
    RDS[(Private RDS Postgres)]
    Bucket[(Private S3)]
    ECS --> RDS
    ECS --> Bucket
  end
```

`terraform/` describes a private VPC, a private RDS PostgreSQL instance, a private S3 bucket, and an ECS Fargate service.
Nothing in CI applies that plan.
The plan job runs only when someone starts the workflow by hand and the repository variables are set.
Generated passwords stay in local Terraform state at apply time.
They are not in this repo.

## The mounting-plate demo

Create a project.
The editor starts from a 120 by 80 by 10 mm plate centered on the origin and sitting on the work plane.
Place four cylinders of diameter 8 mm and height 20 mm at the corner centers, 12 mm in from each edge.
Those centers are x = ±48 mm and y = ±28 mm, with the cylinder center at z = 10 mm so each tool passes through the plate.
Subtract each cylinder from the plate.
Orbit or rotate the view, then undo and redo.
Save, reopen the project, and export STL.
The analytic result is 96000 minus four times π × 16 × 10, which is 93989.38 mm³.
`frontend/e2e/mounting-plate.spec.ts` drives that path in Chromium.

## API

| Method | Path | Role |
| --- | --- | --- |
| GET | `/health` | Anonymous liveness |
| POST | `/api/dev/session` | Development JWT, only when enabled |
| GET | `/api/projects` | List the caller's projects |
| POST | `/api/projects` | Create a project |
| GET | `/api/projects/{id}` | Read one owned project |
| PATCH | `/api/projects/{id}` | Rename |
| DELETE | `/api/projects/{id}` | Delete the project and its versions |
| POST | `/api/projects/{id}/save` | Store the raw JSON body as the next version |
| GET | `/api/projects/{id}/versions` | List immutable versions |
| POST | `/api/projects/{id}/versions/{versionId}/restore` | Copy that version into a new version |
| POST | `/api/projects/{id}/upload-url` | Presigned PUT |
| GET | `/api/projects/{id}/download-url` | Presigned GET for the current or chosen version |

Another user's project returns 404.
A missing or invalid token returns 401.
OpenAPI is the Swagger document, not a second hand-written spec.

## Tests and measured times

Frontend unit tests are `npm test` in `frontend/`.
The browser demo is `npm run e2e`.
GitHub Actions runs that same demo against PostgreSQL, with the API storing files on local disk.
Backend tests are `dotnet test` in `backend/` and need Docker for Testcontainers.

These numbers were measured on this machine on 2 December 2026.
They are single runs, not a published benchmark suite.
After libcascade was already loaded, building and tessellating the four-hole solid took 80.5 ms and reported a volume of 93989.38 mm³.
In the Playwright Chromium window, `requestAnimationFrame` fired 61 times during one second while that finished plate was on screen.

## Trade-offs

The default storage provider is local disk so the API tests do not require MinIO.
Set `Storage__Provider` to `S3` for MinIO or for the bucket described in Terraform.
The S3 client uses path-style URLs and signs with `Storage:Region`, which defaults to `us-east-1` so local MinIO keeps working.
STEP export uses `STEPControl_Writer` in As-Is mode.
A unit test checks that the plate file contains `ISO-10303-21` and that a plate raised by 5 mm is written from z = 0 to z = 10.
Imported STL files stay reference meshes because the kernel build does not turn a triangle file back into a reliable solid.
A binary file is still read as triangles when its header starts with the word solid.
Clerk is a second JWT scheme when its authority is configured.
The editor shows Clerk's sign-in screen when `VITE_CLERK_PUBLISHABLE_KEY` is set, and it sends that session token on every API call.
Undo depth is capped at 100 snapshots.
Scaling a boolean is rejected.
A non-uniform scale of a cylinder, cone, or sphere is rebuilt into the solid, so the cylinder can become elliptical.
An elliptical cylinder, cone, or sphere keeps the analytic volume.
Scale the primitives before combining them.
