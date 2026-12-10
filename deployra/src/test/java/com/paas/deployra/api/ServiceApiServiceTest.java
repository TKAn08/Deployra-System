package com.paas.deployra.api;

import com.paas.deployra.api.dto.DeploymentDtos;
import com.paas.deployra.common.InvalidRequestException;
import com.paas.deployra.entitlement.EntitlementService;
import com.paas.deployra.paas.AppService;
import com.paas.deployra.paas.AppServiceRepository;
import com.paas.deployra.paas.Deployment;
import com.paas.deployra.paas.DeploymentRepository;
import com.paas.deployra.paas.Project;
import com.paas.deployra.paas.SourceUpload;
import com.paas.deployra.paas.SourceUploadService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ServiceApiServiceTest {

    private AppServiceRepository services;
    private DeploymentRepository deployments;
    private EntitlementService entitlements;
    private ProjectApiService projects;
    private SourceUploadService sourceUploads;
    private ServiceApiService api;
    private AppService service;

    @BeforeEach
    void setUp() {
        services = mock(AppServiceRepository.class);
        deployments = mock(DeploymentRepository.class);
        entitlements = mock(EntitlementService.class);
        projects = mock(ProjectApiService.class);
        sourceUploads = mock(SourceUploadService.class);
        api = new ServiceApiService(services, deployments, entitlements, projects, sourceUploads);

        Project project = new Project();
        project.setId(10L);
        service = new AppService();
        service.setId(50L);
        service.setName("demo");
        service.setSlug("demo-123");
        service.setProject(project);
        when(services.findByIdAndProjectOwnerIdAndDeletedAtIsNull(50L, 1L)).thenReturn(Optional.of(service));
    }

    @Test
    void enqueueDeployUsesGitWhenRepoUrlIsPresent() {
        service.setRepoUrl("https://github.com/acme/demo.git");
        Deployment queued = new Deployment();
        queued.setId(77L);
        queued.setStatus(Deployment.Status.QUEUED);
        queued.setTrigger(Deployment.Trigger.MANUAL);
        queued.setSourceType(Deployment.SourceType.GIT);
        when(sourceUploads.deployFromGit(1L, 50L)).thenReturn(queued);

        DeploymentDtos.View view = api.enqueueDeploy(50L, 1L);

        assertEquals(77L, view.id());
        assertEquals(Deployment.SourceType.GIT, view.sourceType());
        verify(sourceUploads).deployFromGit(1L, 50L);
    }

    @Test
    void enqueueDeployFallsBackToLatestUploadedZip() {
        SourceUpload upload = new SourceUpload();
        upload.setId(99L);
        Deployment previous = new Deployment();
        previous.setUpload(upload);
        when(deployments.findByServiceIdOrderByCreatedAtDesc(50L)).thenReturn(List.of(previous));

        Deployment queued = new Deployment();
        queued.setId(88L);
        queued.setStatus(Deployment.Status.QUEUED);
        queued.setTrigger(Deployment.Trigger.MANUAL);
        queued.setSourceType(Deployment.SourceType.ZIP);
        when(sourceUploads.deployUpload(1L, 50L, 99L)).thenReturn(queued);

        DeploymentDtos.View view = api.enqueueDeploy(50L, 1L);

        assertEquals(88L, view.id());
        assertEquals(Deployment.SourceType.ZIP, view.sourceType());
        verify(sourceUploads).deployUpload(1L, 50L, 99L);
    }

    @Test
    void enqueueDeployRejectsServiceWithoutRepoOrZip() {
        when(deployments.findByServiceIdOrderByCreatedAtDesc(50L)).thenReturn(List.of());
        assertThrows(InvalidRequestException.class, () -> api.enqueueDeploy(50L, 1L));
    }
}
