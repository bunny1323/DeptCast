import asyncio
import importlib
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import main


class BlueprintTaskFailureTests(unittest.TestCase):
    def setUp(self):
        main.JOBS.clear()
        main.JOBS["job-1"] = {
            "status": "queued",
            "result": None,
            "error": None,
            "owner_id": "organization-1",
        }
        self.request = main.VideoGenerationRequest(
            department="Human Resources",
            dimension="16:9",
            prompt="Create an onboarding blueprint.",
            style="Cinematic",
            template="Onboarding",
        )

    def test_job_status_exposes_import_cause_without_secrets(self):
        secret = "local-test-secret-value"
        with (
            patch.dict(os.environ, {"GEMINI_API_KEY": secret, "AUTOGEN_SECRET": "local-auth-secret"}),
            patch.object(
                main,
                "run_autogen_blueprint",
                side_effect=ImportError(
                    f"Please install `google-generativeai` to use Google OpenAI API. {secret}"
                ),
            ),
            patch.object(
                main,
                "_gemini_import_error",
                return_value=ModuleNotFoundError("No module named 'PIL'"),
            ),
            self.assertLogs("main", level="ERROR") as captured,
        ):
            main.run_blueprint_task("job-1", self.request)

        self.assertEqual(main.JOBS["job-1"]["status"], "failed")
        status = asyncio.run(main.get_job_status("job-1", "organization-1"))
        self.assertIn("ModuleNotFoundError", status["error"])
        self.assertIn("No module named 'PIL'", status["error"])
        self.assertNotIn(secret, status["error"])
        self.assertNotIn("local-auth-secret", status["error"])
        self.assertTrue(any("No module named 'PIL'" in message for message in captured.output))
        self.assertTrue(all(secret not in message for message in captured.output))
        self.assertTrue(all("local-auth-secret" not in message for message in captured.output))

    def test_legacy_gemini_modules_and_client_initialize_without_network(self):
        for module_name in ("google.generativeai", "vertexai", "autogen"):
            with self.subTest(module=module_name):
                self.assertIsNotNone(importlib.import_module(module_name))

        from autogen.oai.client import gemini_import_exception
        from autogen.oai.gemini import GeminiClient

        self.assertIsNone(gemini_import_exception)
        self.assertIsNotNone(GeminiClient(api_key="diagnostic-placeholder"))

        agent = importlib.import_module("autogen").AssistantAgent(
            name="gemini-initialization-check",
            llm_config={
                "config_list": [{
                    "model": "gemini-3-flash-preview",
                    "api_key": "diagnostic-placeholder",
                    "api_type": "google",
                }]
            },
        )
        self.assertEqual(agent.name, "gemini-initialization-check")


if __name__ == "__main__":
    unittest.main()
