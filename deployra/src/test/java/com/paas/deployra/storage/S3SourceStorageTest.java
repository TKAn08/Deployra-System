package com.paas.deployra.storage;

import com.paas.deployra.paas.SourceUpload;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import software.amazon.awssdk.core.ResponseInputStream;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.http.AbortableInputStream;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectResponse;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.model.PutObjectResponse;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class S3SourceStorageTest {

    private S3Client s3;
    private S3SourceStorage storage;

    @BeforeEach
    void setUp() {
        s3 = mock(S3Client.class);
        storage = new S3SourceStorage(s3, "deployra-sources", "/prod/");
    }

    private static InputStream stream(String text) {
        return new ByteArrayInputStream(text.getBytes(StandardCharsets.UTF_8));
    }

    @Test
    void backendIsS3() {
        assertEquals(SourceUpload.StorageBackend.S3, storage.backend());
    }

    @Test
    void putUploadsToBucketWithNormalizedPrefix() {
        when(s3.putObject(any(PutObjectRequest.class), any(RequestBody.class)))
                .thenReturn(PutObjectResponse.builder().build());

        byte[] payload = "zip-data".getBytes(StandardCharsets.UTF_8);
        storage.put("uploads/7/app.zip", new ByteArrayInputStream(payload), payload.length);

        ArgumentCaptor<PutObjectRequest> captor = ArgumentCaptor.forClass(PutObjectRequest.class);
        verify(s3).putObject(captor.capture(), any(RequestBody.class));
        assertEquals("deployra-sources", captor.getValue().bucket());
        assertEquals("prod/uploads/7/app.zip", captor.getValue().key());
        assertEquals(payload.length, captor.getValue().contentLength());
    }

    @Test
    void sizeMismatchRejectsWithoutUploadingToS3() {
        assertThrows(StorageException.class,
                () -> storage.put("uploads/7/app.zip", stream("abc"), 99));
        verify(s3, never()).putObject(any(PutObjectRequest.class), any(RequestBody.class));
    }

    @Test
    void openReturnsStreamAndWrapsNoSuchKey() throws Exception {
        byte[] bytes = "hello".getBytes(StandardCharsets.UTF_8);
        ResponseInputStream<GetObjectResponse> response = new ResponseInputStream<>(
                GetObjectResponse.builder().build(),
                AbortableInputStream.create(new ByteArrayInputStream(bytes)));
        when(s3.getObject(any(GetObjectRequest.class))).thenReturn(response);

        try (InputStream in = storage.open("uploads/7/app.zip")) {
            assertEquals("hello", new String(in.readAllBytes(), StandardCharsets.UTF_8));
        }

        when(s3.getObject(any(GetObjectRequest.class)))
                .thenThrow(NoSuchKeyException.builder().message("missing").build());
        assertThrows(StorageException.class, () -> storage.open("uploads/7/missing.zip"));
    }

    @Test
    void deleteRemovesObjectWithPrefix() {
        storage.delete("uploads/7/app.zip");

        ArgumentCaptor<DeleteObjectRequest> captor = ArgumentCaptor.forClass(DeleteObjectRequest.class);
        verify(s3).deleteObject(captor.capture());
        assertEquals("deployra-sources", captor.getValue().bucket());
        assertEquals("prod/uploads/7/app.zip", captor.getValue().key());
    }

    @Test
    void rejectsInvalidKeys() {
        assertThrows(StorageException.class, () -> storage.put("../evil.zip", stream("x"), 1));
        assertThrows(StorageException.class, () -> storage.open("/etc/passwd"));
        assertThrows(StorageException.class, () -> storage.delete("uploads//x.zip"));
    }
}
