import importlib
import importlib.metadata
import importlib.util
import logging
import os
import re
import sys
import traceback
import uuid
from typing import Optional

from fastapi import BackgroundTasks, Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel

from agents import run_autogen_blueprint, run_autogen_workflow

app = FastAPI(title="DeptCast AutoGen Microservice")
logger = logging.getLogger(__name__)

# Simple in-memory storage for background jobs
JOBS = {}


def _redact_sensitive_values(value: str) -> str:
    for variable in ("GEMINI_API_KEY", "AUTOGEN_SECRET"):
        secret = os.getenv(variable)
        if secret:
            value = value.replace(secret, "[REDACTED]")
    return re.sub(r"\bAIza[0-9A-Za-z_-]{20,}\b", "[REDACTED]", value)


def _gemini_import_error() -> Optional[Exception]:
    try:
        from autogen.oai.client import gemini_import_exception
    except Exception as error:
        return error
    return gemini_import_exception


def _diagnostic_for_exception(error: Exception) -> str:
    diagnostic = f"{type(error).__name__}: {error}"
    if "google-generativeai" in str(error):
        import_error = _gemini_import_error()
        if import_error is not None:
            diagnostic += (
                "; AutoGen Gemini provider import failed with "
                f"{type(import_error).__name__}: {import_error}"
            )
    return _redact_sensitive_values(diagnostic)[:2000]


def _log_failure(operation: str, error: Exception, job_id: Optional[str] = None) -> str:
    diagnostic = _diagnostic_for_exception(error)
    formatted_traceback = _redact_sensitive_values(
        "".join(traceback.format_exception(type(error), error, error.__traceback__))
    )
    logger.error(
        "%s failed job_id=%s diagnostic=%s\n%s",
        operation,
        job_id or "n/a",
        diagnostic,
        formatted_traceback,
    )
    return diagnostic


@app.on_event("startup")
async def log_runtime_diagnostics():
    versions = {}
    for distribution in ("pyautogen", "ag2"):
        try:
            versions[distribution] = importlib.metadata.version(distribution)
        except importlib.metadata.PackageNotFoundError:
            versions[distribution] = "not installed"

    logger.info(
        "AutoGen runtime: executable=%s python=%s pyautogen=%s ag2=%s",
        sys.executable,
        sys.version.split()[0],
        versions["pyautogen"],
        versions["ag2"],
    )

    for module_name in (
        "google.generativeai",
        "vertexai",
        "autogen",
        "autogen.oai.gemini",
    ):
        try:
            spec = importlib.util.find_spec(module_name)
            if spec is None:
                logger.error("AutoGen dependency diagnostic: module=%s spec=missing", module_name)
                continue
            module = importlib.import_module(module_name)
            logger.info(
                "AutoGen dependency diagnostic: module=%s import=ok origin=%s",
                module_name,
                spec.origin,
            )
        except Exception as error:
            logger.error(
                "AutoGen dependency diagnostic: module=%s import=failed diagnostic=%s",
                module_name,
                _diagnostic_for_exception(error),
            )

    import_error = _gemini_import_error()
    if import_error is not None:
        logger.error(
            "AutoGen Gemini provider failed to import: %s",
            _redact_sensitive_values(
                f"{type(import_error).__name__}: {import_error}"
            ),
        )


@app.get("/")
@app.get("/health")
async def health_check():
    return {"status": "ok", "service": "autogen-microservice", "version": "1.1"}

class VideoGenerationRequest(BaseModel):
    department: str
    dimension: str
    prompt: str
    style: str
    template: str
    targetDuration: Optional[int] = 15



async def verify_api_key(x_api_secret: str = Header(None)):
    expected_secret = os.getenv("AUTOGEN_SECRET")
    is_production = (
        os.getenv("NODE_ENV", "").lower() == "production"
        or os.getenv("RENDER", "").lower() == "true"
    )
    if not expected_secret and is_production:
        raise HTTPException(status_code=503, detail="AutoGen service authentication is not configured.")
    if expected_secret and x_api_secret != expected_secret:
        raise HTTPException(status_code=403, detail="Unauthorized: Invalid or missing API Secret.")
    return x_api_secret

@app.post("/generate-script", dependencies=[Depends(verify_api_key)])
async def generate_script(req: VideoGenerationRequest):
    try:
        print("Starting AutoGen script and scene generation.")
        result = run_autogen_workflow(
            department=req.department,
            style=req.style,
            template=req.template,
            dimension=req.dimension,
            user_prompt=req.prompt,
            target_duration=req.targetDuration
        )
        return {"status": "success", **result}
    except Exception as error:
        diagnostic = _log_failure("AutoGen script and scene generation", error)
        error_msg = str(error).lower()
        if any(keyword in error_msg for keyword in ["quota", "credit", "limit", "rate limit", "balance"]):
            raise HTTPException(status_code=402, detail="AI Quota Exceeded: Please check your API credits/limits.")
        raise HTTPException(status_code=500, detail=diagnostic) from error



def run_blueprint_task(job_id: str, req: VideoGenerationRequest):
    try:
        JOBS[job_id]["status"] = "processing"
        blueprint = run_autogen_blueprint(
            department=req.department,
            style=req.style,
            template=req.template,
            dimension=req.dimension,
            user_prompt=req.prompt
        )
        JOBS[job_id]["status"] = "completed"
        JOBS[job_id]["result"] = blueprint
    except Exception as error:
        diagnostic = _log_failure("AutoGen blueprint generation", error, job_id)
        JOBS[job_id]["status"] = "failed"
        JOBS[job_id]["error"] = diagnostic

@app.post("/generate-blueprint-text", dependencies=[Depends(verify_api_key)])
async def generate_blueprint_text(
    req: VideoGenerationRequest,
    background_tasks: BackgroundTasks,
    x_deptcast_job_owner: str = Header(None)
):
    if not x_deptcast_job_owner:
        raise HTTPException(status_code=400, detail="A job owner is required.")

    job_id = str(uuid.uuid4())
    JOBS[job_id] = {
        "status": "queued",
        "result": None,
        "error": None,
        "owner_id": x_deptcast_job_owner
    }
    
    background_tasks.add_task(run_blueprint_task, job_id, req)
    
    return {"status": "queued", "job_id": job_id}

@app.get("/jobs/{job_id}", dependencies=[Depends(verify_api_key)])
async def get_job_status(job_id: str, x_deptcast_job_owner: str = Header(None)):
    if job_id not in JOBS:
        raise HTTPException(status_code=404, detail="Job not found")
    job = JOBS[job_id]
    if not x_deptcast_job_owner or job["owner_id"] != x_deptcast_job_owner:
        raise HTTPException(status_code=404, detail="Job not found")
    return {key: value for key, value in job.items() if key != "owner_id"}



if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", 8000))
    uvicorn.run(app, host="0.0.0.0", port=port)
